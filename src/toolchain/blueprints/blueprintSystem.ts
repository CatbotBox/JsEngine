import {isBlueprintValue} from "../../engine/blueprints/blueprintValues";
import {FieldAccess} from "./blueprintAccess";
import {
    BEFORE_TRANSLATION_GROUP,
    COMMAND_BUFFER_OF,
    COMPONENT_LOOKUP,
    ENTITIES_INCLUDING_DISABLED,
    ENTITY_TYPE,
    INCLUDING_DISABLED,
    INPUT_RESOURCE,
    NETWORK_ROLES,
    RESOLVE_INPUT_ACTIONS,
    RESOLVED_INPUT_ACTIONS_TYPE,
    SYSTEM_CLASS,
    SYSTEM_CTOR_TYPE,
    UNCHANGED,
    VEC2,
    VEC3,
} from "./blueprintEngineNames";
import {pinKey} from "./blueprintGraph";
import type {BlueprintGraph, PinEnd, ResolvedEvent, ResolvedNode} from "./blueprintGraph";
import {BlueprintLines} from "./blueprintLines";
import type {SourceLine} from "./blueprintLines";
import {vectorText} from "./blueprintModule";
import type {BlueprintModule} from "./blueprintModule";
import {BlueprintNames, identifierFrom, propertyAccess, propertyKey} from "./blueprintNames";
import {atomic, compound} from "./blueprintNodeDefinition";
import type {
    BlueprintExpression,
    DataContext,
    EventContext,
    ExpressionContext,
    EventLoop,
    FrameStateKind,
    StatementContext,
    SystemContext,
} from "./blueprintNodeDefinition";
import {ENTITY_ROW_KEY, PassEmitter, ROW_PARAMETER} from "./blueprintPass";
import type {RowMode} from "./blueprintPass";
import {EXEC_THEN, literalTypeOf, PENDING_ENTITY} from "./blueprintPins";
import type {BlueprintPinType} from "./blueprintPins";
import type {BlueprintProblems} from "./blueprintProblems";
import type {BlueprintScope} from "./blueprintScope";
import {BlueprintTraceLines} from "./blueprintTraceLines";
import {NO_STEPS_CONSTANT, NO_STEPS_VALUE} from "./nodes/input";

const OWNERS_MEMBER = "_owners";
const UNSTARTED_MEMBER = "_unstarted";
const ACTIONS_MEMBER = "_actions";
const BEGIN_CALLBACK = "_beginRow";
const UPDATE_CALLBACK = "_updateRow";
const MEMBER_PREFIX = "_";
const INPUT_LOCAL = "input";
const WROTE_LOCAL = "wrote";
const THIS_WORLD = "this.world";
const ACTION_NAMES_HINT = "ACTION_NAMES";
const WITH_ENTITY_HINT = "WITH_ENTITY";
const NO_OWNERS_HINT = "NO_OWNERS";
const NO_OWNERS_VALUE = "0";
const DEFAULT_ROLES = "ClientAndServer";
const LIST_SEPARATOR = ", ";
const CONDITION_SEPARATOR = " && ";
const ROW_MODES: readonly RowMode[] = ["read", "write", "optional"];
const UNRESOLVED_OUTPUT = "undefined";
const KEY_SEPARATOR = "\0";

interface FrameState {
    readonly member: string;
    readonly kind: FrameStateKind;
    readonly initializer: string;
    readonly nodeId: string;
}

interface FrameValue {
    readonly member: string;
    readonly type: string;
    readonly initializer: string;
    readonly nodeId: string;
}

interface SystemMember {
    readonly member: string;
    readonly initializer: string;
    readonly nodeId: string;
}

interface PassNames {
    readonly rows: string;
    readonly rowType: string;
}

export interface SystemLines {
    readonly startedTag: boolean;
    readonly constants: readonly string[];
    readonly rowTypes: readonly string[];
    readonly system: readonly SourceLine[];
}

function parenthesized(expression: BlueprintExpression): string {
    return expression.atomic ? expression.text : `(${expression.text})`;
}

export class SystemEmitter {
    private readonly members = new BlueprintNames([OWNERS_MEMBER, UNSTARTED_MEMBER, ACTIONS_MEMBER, BEGIN_CALLBACK, UPDATE_CALLBACK]);
    private readonly begin = new PassEmitter("begin");
    private readonly update = new PassEmitter("update");
    private readonly access: FieldAccess;
    private readonly trace: BlueprintTraceLines;
    private readonly frameStates: FrameState[] = [];
    private readonly frameValues = new Map<string, FrameValue>();
    private readonly systemMembers = new Map<string, SystemMember>();
    private readonly actions: string[] = [];
    private readonly reportedReads = new Set<string>();
    private inputUsed = false;
    private tracing = false;

    public constructor(
        private readonly module: BlueprintModule,
        private readonly scope: BlueprintScope,
        private readonly graph: BlueprintGraph,
        private readonly problems: BlueprintProblems,
    ) {
        this.access = new FieldAccess(module, this.members);
        this.trace = new BlueprintTraceLines(module);
    }

    private systemContext(nodeId: string): SystemContext {
        const module = this.module;
        return {
            value: source => module.value(source),
            type: source => module.type(source),
            constant: (nameHint, text) => module.constant(nameHint, text),
            moduleFunction: (nameHint, lines) => module.moduleFunction(nameHint, lines),
            world: THIS_WORLD,
            systemMember: (nameHint, initializer) => this.systemMember(nodeId, nameHint, initializer),
            ownComponent: () => module.componentName,
        };
    }

    private systemMember(nodeId: string, nameHint: string, initializer: string): string {
        const key = `${nameHint}${KEY_SEPARATOR}${initializer}`;
        const known = this.systemMembers.get(key);
        if (known !== undefined) return `this.${known.member}`;
        const member = this.members.claim(`${MEMBER_PREFIX}${identifierFrom(nameHint)}`);
        this.systemMembers.set(key, {member, initializer, nodeId});
        return `this.${member}`;
    }

    public emit(): SystemLines | undefined {
        for (const event of this.graph.events) this.emitEvent(event);
        if (!this.begin.hasEvents && !this.update.hasEvents) return undefined;
        return this.assemble();
    }

    private emitEvent(event: ResolvedEvent): void {
        const id = event.node.id;
        if (!this.graph.execTargets.has(pinKey(id, EXEC_THEN))) return;
        const pass = event.definition.pass === "begin" ? this.begin : this.update;
        const trigger = event.definition.emit(this.eventContext(event));
        pass.events.push(id);
        const body = () => {
            pass.lines.line(this.trace.ran(id), id);
            this.chain(pass, id, EXEC_THEN);
        };
        switch (trigger.kind) {
            case "always":
                pass.runsEveryFrame = true;
                pass.inScope(body);
                return;
            case "flag":
                pass.idleConditions.push(`!${trigger.state}`);
                this.block(pass, id, `if (${trigger.state}) {`, body);
                return;
            case "count": {
                const none = this.noSteps();
                pass.idleConditions.push(`${trigger.state} === ${none}`);
                this.block(pass, id, `for (let remaining = ${trigger.state}; remaining > ${none}; remaining--) {`, body);
                return;
            }
            case "each":
                pass.idleConditions.push(trigger.idle);
                this.block(pass, id, trigger.head, () => this.eventLoopBody(pass, id, trigger, body));
                return;
        }
    }

    private eventLoopBody(pass: PassEmitter, nodeId: string, loop: EventLoop, body: () => void): void {
        pass.lines.line(`if (${loop.skip}) continue;`, nodeId);
        for (const output of loop.gives) pass.give(pinKey(nodeId, output.pin), output.expression);
        body();
    }

    private block(pass: PassEmitter, nodeId: string, head: string, body: () => void): void {
        pass.lines.line(head, nodeId);
        this.nested(pass, body);
        pass.lines.line("}", nodeId);
    }

    private chain(pass: PassEmitter, nodeId: string, pin: string): void {
        const target = this.graph.execTargets.get(pinKey(nodeId, pin));
        if (target === undefined) return;
        const resolved = this.graph.nodes.get(target.nodeId)!;
        const definition = resolved.definition;
        if (definition.kind !== "statement") throw new Error(`${target.nodeId} continues execution but is not a statement node`);
        pass.lines.line(this.trace.ran(target.nodeId), target.nodeId);
        definition.emit(this.statementContext(pass, resolved));
    }

    private eventContext(event: ResolvedEvent): EventContext {
        const pass = event.definition.pass === "begin" ? this.begin : this.update;
        return {
            ...this.systemContext(event.node.id),
            settings: event.settings,
            input: () => {
                this.inputUsed = true;
                return INPUT_LOCAL;
            },
            actionReference: action => {
                if (!this.actions.includes(action)) this.actions.push(action);
                return propertyAccess(`this.${ACTIONS_MEMBER}`, action);
            },
            frameState: (nameHint, kind, initializer) => {
                const member = this.members.claim(`${MEMBER_PREFIX}${identifierFrom(nameHint)}`);
                this.frameStates.push({member, kind, initializer, nodeId: event.node.id});
                return `this.${member}`;
            },
            frameValue: (nameHint, type, initializer) => this.frameValue(event.node.id, nameHint, type, initializer),
            rowEntity: () => {
                pass.usesEntity = true;
                return `${ROW_PARAMETER}.${ENTITY_ROW_KEY}`;
            },
            local: nameHint => this.module.names.claim(nameHint),
        };
    }

    private frameValue(nodeId: string, nameHint: string, type: string, initializer: string): string {
        const key = `${nameHint}${KEY_SEPARATOR}${initializer}`;
        const known = this.frameValues.get(key);
        if (known !== undefined) return `this.${known.member}`;
        const member = this.members.claim(`${MEMBER_PREFIX}${identifierFrom(nameHint)}`);
        this.frameValues.set(key, {member, type, initializer, nodeId});
        return `this.${member}`;
    }

    private dataContext(pass: PassEmitter, resolved: ResolvedNode): DataContext {
        return {
            ...this.systemContext(resolved.node.id),
            settings: resolved.settings,
            input: pin => this.inputExpression(pass, resolved, pin),
            operand: pin => parenthesized(this.inputExpression(pass, resolved, pin)),
            readField: field => this.access.readField(pass, field),
            selfEntity: () => {
                pass.usesEntity = true;
                return `${ROW_PARAMETER}.${ENTITY_ROW_KEY}`;
            },
            readEntityField: (field, entity) => this.access.readEntityField(field, entity),
            lookup: owner => this.access.lookup(owner),
            componentClass: owner => this.access.classOf(owner),
            readOnly: () => this.access.readOnly(),
        };
    }

    private expressionContext(pass: PassEmitter, resolved: ResolvedNode, output: string): ExpressionContext {
        return {
            ...this.dataContext(pass, resolved),
            output,
            scratch: (nameHint, text) => this.module.nodeConstant(resolved.node.id, nameHint, text),
        };
    }

    private statementContext(pass: PassEmitter, resolved: ResolvedNode): StatementContext {
        const id = resolved.node.id;
        return {
            ...this.dataContext(pass, resolved),
            input: pin => this.guardedInput(pass, resolved, pin),
            operand: pin => parenthesized(this.guardedInput(pass, resolved, pin)),
            nodeId: id,
            sourcePath: this.scope.path,
            line: text => pass.lines.line(text, id),
            indented: body => this.nested(pass, body),
            exec: pin => this.chain(pass, id, pin),
            isLinked: pin => this.graph.execTargets.has(pinKey(id, pin)),
            isGiven: pin => this.graph.dataSources.has(pinKey(id, pin)) || Object.hasOwn(resolved.node.values, pin),
            isRead: pin => this.graph.readOutputs.has(pinKey(id, pin)),
            writeTarget: field => this.access.writeTarget(pass, field),
            wrote: () => this.wrote(pass, id),
            local: nameHint => this.module.names.claim(nameHint),
            give: (pin, expression) => pass.give(pinKey(id, pin), expression),
            commandBuffer: () => `${this.module.value(COMMAND_BUFFER_OF)}(${THIS_WORLD})`,
            ownAssetFields: () => this.scope.ownAssetFields.map(field => ({owner: this.scope.ownOwner, key: field.key, type: field.type})),
        };
    }

    private nested(pass: PassEmitter, body: () => void): void {
        const wroteBefore = pass.wroteKnown;
        pass.lines.indented(() => pass.inScope(body));
        pass.wroteKnown = wroteBefore;
    }

    private wrote(pass: PassEmitter, nodeId: string): void {
        if (pass.wroteKnown) return;
        pass.lines.line(`${WROTE_LOCAL} = true;`, nodeId);
        pass.wroteKnown = true;
    }

    private inputExpression(pass: PassEmitter, resolved: ResolvedNode, pin: string): BlueprintExpression {
        const input = pinKey(resolved.node.id, pin);
        const source = this.graph.dataSources.get(input);
        if (source !== undefined) {
            const producer = this.graph.nodes.get(source.nodeId)!;
            const definition = producer.definition;
            if (definition.kind !== "expression") return this.statementOutput(pass, {nodeId: resolved.node.id, pin}, source);
            const emitted = definition.emit(this.expressionContext(pass, producer, source.pin));
            return this.tracing ? this.trace.value(source.nodeId, source.pin, emitted.text) : emitted;
        }
        const literalAsset = this.graph.literalAssets.get(input);
        if (literalAsset !== undefined) return this.access.readField(pass, literalAsset);
        const declared = resolved.pins.get(pin);
        if (declared === undefined) throw new Error(`${resolved.node.type} has no pin named ${pin}`);
        const value = Object.hasOwn(resolved.node.values, pin) ? resolved.node.values[pin] : declared.fallback;
        return this.literal(declared.type, value);
    }

    private guardedInput(pass: PassEmitter, resolved: ResolvedNode, pin: string): BlueprintExpression {
        const plain = this.inputExpression(pass, resolved, pin);
        this.tracing = true;
        try {
            const traced = this.inputExpression(pass, resolved, pin);
            return traced.text === plain.text ? plain : this.trace.guarded(traced, plain);
        } finally {
            this.tracing = false;
        }
    }

    private statementOutput(pass: PassEmitter, input: PinEnd, output: PinEnd): BlueprintExpression {
        const outputKey = pinKey(output.nodeId, output.pin), inputKey = pinKey(input.nodeId, input.pin);
        const given = pass.given(outputKey);
        if (given !== undefined) return this.tracing ? this.trace.value(output.nodeId, output.pin, given.text) : given;
        if (!this.reportedReads.has(inputKey)) {
            this.reportedReads.add(inputKey);
            this.problems.node(input.nodeId, inputKey, `reads ${outputKey}, which ${output.nodeId} gives only to nodes that run after it on the same execution path`);
        }
        return atomic(UNRESOLVED_OUTPUT);
    }

    private literal(type: BlueprintPinType, value: unknown): BlueprintExpression {
        const literalType = type === "any" ? literalTypeOf(value) : type;
        if (literalType === undefined || literalType === "exec" || literalType === PENDING_ENTITY || !isBlueprintValue(literalType, value)) {
            throw new Error(`${JSON.stringify(value)} is not a ${type} literal`);
        }
        switch (literalType) {
            case "vec2":
                return atomic(this.module.constant("VEC2_VALUE", vectorText(this.module.value(VEC2), value as readonly number[])));
            case "vec3":
                return atomic(this.module.constant("VEC3_VALUE", vectorText(this.module.value(VEC3), value as readonly number[])));
            case "number":
            case "integer":
                return (value as number) < 0 ? compound(String(value)) : atomic(String(value));
            default:
                return atomic(this.module.valueText(literalType, value));
        }
    }

    private noSteps(): string {
        return this.module.constant(NO_STEPS_CONSTANT, NO_STEPS_VALUE);
    }

    private rowSpecText(pass: PassEmitter): string {
        const groups = ROW_MODES.flatMap(mode => {
            const entries = pass.entriesIn(mode);
            return entries.length === 0 ? [] : [`${mode}: {${entries.map(entry => `${entry.key}: ${this.access.classOf(entry.owner)}`).join(LIST_SEPARATOR)}}`];
        });
        return `{${groups.join(LIST_SEPARATOR)}}`;
    }

    private streamsRows(pass: PassEmitter): boolean {
        return pass.rowsHaveEntity || pass.rows.size > 0;
    }

    private rowTypeLines(pass: PassEmitter, name: string): string[] {
        const members = [...pass.rows.values()].map(entry => `readonly ${entry.key}: ${this.access.rowTypeOf(entry)};`);
        if (pass.rowsHaveEntity) members.push(`readonly ${ENTITY_ROW_KEY}: ${this.module.type(ENTITY_TYPE)};`);
        const lines = new BlueprintLines();
        lines.line(`interface ${name} {`);
        lines.indented(() => members.forEach(member => lines.line(member)));
        lines.line("}");
        return lines.lines.map(line => line.text);
    }

    private assemble(): SystemLines {
        const module = this.module;
        const constants: string[] = [];
        const rowTypes: string[] = [];
        const actionTable = this.actions.length === 0 ? undefined : module.names.claim(ACTION_NAMES_HINT);
        if (actionTable !== undefined) {
            const entries = this.actions.map(action => `${propertyKey(action)}: ${JSON.stringify(action)}`).join(LIST_SEPARATOR);
            constants.push(`const ${actionTable} = {${entries}} as const;`);
        }
        const includeDisabled = this.scope.document.component.includeDisabled;
        const needsEntity = this.begin.hasEvents || (this.update.hasEvents && this.update.usesEntity);
        const withEntity = needsEntity && !includeDisabled ? module.names.claim(WITH_ENTITY_HINT) : undefined;
        if (withEntity !== undefined) constants.push(`const ${withEntity} = {includeEntity: true} as const;`);
        const names = new Map<PassEmitter, PassNames>();
        for (const pass of [this.begin, this.update].filter(each => each.hasEvents && this.streamsRows(each))) {
            const isBegin = pass === this.begin;
            const passNames = {rows: module.names.claim(isBegin ? "BEGIN_ROWS" : "UPDATE_ROWS"), rowType: module.names.claim(isBegin ? "BeginRow" : "UpdateRow")};
            constants.push(`const ${passNames.rows} = ${this.rowSpecText(pass)};`);
            if (rowTypes.length > 0) rowTypes.push("");
            rowTypes.push(...this.rowTypeLines(pass, passNames.rowType));
            names.set(pass, passNames);
        }
        const entityOptions = needsEntity && includeDisabled ? module.value(ENTITIES_INCLUDING_DISABLED) : withEntity;
        constants.push(this.trace.declaration());
        return {startedTag: this.begin.hasEvents, constants, rowTypes, system: this.systemLines(actionTable, entityOptions, names)};
    }

    private systemLines(actionTable: string | undefined, entityOptions: string | undefined, names: ReadonlyMap<PassEmitter, PassNames>): SourceLine[] {
        const module = this.module, settings = this.scope.document.settings;
        const system = module.value(SYSTEM_CLASS);
        const out = new BlueprintLines();
        out.line(`export class ${module.systemName} extends ${system} {`);
        out.indented(() => {
            this.fieldLines(out, actionTable);
            out.line("");
            out.line("protected override systemGroup() {");
            out.indented(() => out.line(`return ${module.value(BEFORE_TRANSLATION_GROUP)};`));
            out.line("}");
            this.orderLines(out, "updateAfter", settings.after, system);
            this.orderLines(out, "updateBefore", settings.before, system);
            if (settings.roles !== DEFAULT_ROLES) {
                const roles = module.value(NETWORK_ROLES);
                out.line("");
                out.line(`override networkRoles(): ${roles} {`);
                out.indented(() => out.line(`return ${roles}.${settings.roles};`));
                out.line("}");
            }
            this.createLines(out, actionTable);
            this.updateLines(out, entityOptions, names);
            this.callbackLines(out, this.begin, BEGIN_CALLBACK, names);
            this.callbackLines(out, this.update, UPDATE_CALLBACK, names);
        });
        out.line("}");
        return [...out.lines];
    }

    private fieldLines(out: BlueprintLines, actionTable: string | undefined): void {
        const own = this.module.componentName;
        if (this.update.hasEvents) out.line(`private readonly ${OWNERS_MEMBER} = this.createEntityQuery([${own}]);`);
        if (this.begin.hasEvents) out.line(`private readonly ${UNSTARTED_MEMBER} = this.createEntityQuery([${own}], [${this.module.tagName}]);`);
        for (const lookup of this.access.lookups.values()) out.line(`private readonly ${lookup.member} = new ${this.module.value(COMPONENT_LOOKUP)}(this, ${lookup.className});`);
        for (const member of this.systemMembers.values()) out.line(`private readonly ${member.member} = ${member.initializer};`, member.nodeId);
        if (actionTable !== undefined) out.line(`private ${ACTIONS_MEMBER}!: ${this.module.type(RESOLVED_INPUT_ACTIONS_TYPE)}<typeof ${actionTable}>;`);
        for (const resource of this.access.resources.values()) out.line(`private ${resource.member}!: ${resource.className};`);
        for (const state of this.frameStates) out.line(`private ${state.member} = ${state.kind === "flag" ? "false" : this.noSteps()};`, state.nodeId);
        for (const value of this.frameValues.values()) out.line(`private ${value.member}!: ${value.type};`, value.nodeId);
    }

    private orderLines(out: BlueprintLines, method: string, systems: readonly string[], system: string): void {
        if (systems.length === 0) return;
        const ordered = systems.map(name => this.module.value(this.scope.catalog.systems.get(name)!.source));
        out.line("");
        out.line(`override ${method}(): readonly ${this.module.type(SYSTEM_CTOR_TYPE)}<${system}>[] {`);
        out.indented(() => out.line(`return [${ordered.join(LIST_SEPARATOR)}];`));
        out.line("}");
    }

    private createLines(out: BlueprintLines, actionTable: string | undefined): void {
        const lines: string[] = [];
        if (!this.scope.document.component.includeDisabled) lines.push(`this.requireAnyForUpdate(this.${this.update.hasEvents ? OWNERS_MEMBER : UNSTARTED_MEMBER});`);
        for (const resource of this.access.resources.values()) lines.push(`this.requireResourceForUpdate(${resource.className});`);
        if (actionTable !== undefined) lines.push(`this.${ACTIONS_MEMBER} = ${this.module.value(RESOLVE_INPUT_ACTIONS)}(${THIS_WORLD}, ${actionTable});`);
        if (lines.length === 0) return;
        out.line("");
        out.line("protected override onCreate(): void {");
        out.indented(() => lines.forEach(line => out.line(line)));
        out.line("}");
    }

    private updateLines(out: BlueprintLines, entityOptions: string | undefined, names: ReadonlyMap<PassEmitter, PassNames>): void {
        const includeDisabled = this.scope.document.component.includeDisabled;
        out.line("");
        out.line("onUpdate(): void {");
        out.indented(() => {
            out.line(this.trace.resolve(this.scope.document.component.name, this.scope.path));
            if (this.inputUsed) out.line(`const ${INPUT_LOCAL} = ${THIS_WORLD}.resources.get(${this.module.value(INPUT_RESOURCE)});`);
            for (const resource of this.access.resources.values()) out.line(`this.${resource.member} = ${THIS_WORLD}.resources.get(${resource.className});`);
            const begin = names.get(this.begin);
            if (begin !== undefined) {
                const stream = `this.${UNSTARTED_MEMBER}.stream(${begin.rows}, ${entityOptions})`;
                this.streamLines(out, `${stream}.consume(${this.trace.rows(`this.${BEGIN_CALLBACK}`)});`, `${stream}.consume(this.${BEGIN_CALLBACK});`);
            }
            for (const state of this.frameStates) out.line(`this.${state.member} = ${state.initializer};`, state.nodeId);
            for (const value of this.frameValues.values()) out.line(`this.${value.member} = ${value.initializer};`, value.nodeId);
            if (!this.update.hasEvents) return;
            if (!this.update.runsEveryFrame) out.line(`if (${this.update.idleConditions.join(CONDITION_SEPARATOR)}) return;`);
            const update = names.get(this.update);
            const tracedRows = this.trace.rows(`this.${UPDATE_CALLBACK}`);
            const tracedOptions = this.update.usesEntity ? entityOptions! : this.trace.rowOptions(includeDisabled);
            if (update === undefined) {
                const count = includeDisabled ? "entityCountIncludingDisabled" : "enabledEntityCount";
                const none = this.module.constant(NO_OWNERS_HINT, NO_OWNERS_VALUE);
                const traced = `this.${OWNERS_MEMBER}.stream(${this.trace.entityOnlyRows()}${LIST_SEPARATOR}${tracedOptions}).consume(${tracedRows});`;
                this.streamLines(out, traced, `for (let remaining = this.${OWNERS_MEMBER}.${count}(); remaining > ${none}; remaining--) this.${UPDATE_CALLBACK}();`);
                return;
            }
            const options = this.update.usesEntity ? `${LIST_SEPARATOR}${entityOptions}` : includeDisabled ? `${LIST_SEPARATOR}${this.module.value(INCLUDING_DISABLED)}` : "";
            const stream = `this.${OWNERS_MEMBER}.stream(${update.rows}`;
            this.streamLines(out, `${stream}${LIST_SEPARATOR}${tracedOptions}).consume(${tracedRows});`, `${stream}${options}).consume(this.${UPDATE_CALLBACK});`);
        });
        out.line("}");
    }

    private streamLines(out: BlueprintLines, traced: string, plain: string): void {
        for (const line of this.trace.streams(traced, plain)) out.line(line);
    }

    private callbackLines(out: BlueprintLines, pass: PassEmitter, callback: string, names: ReadonlyMap<PassEmitter, PassNames>): void {
        if (!pass.hasEvents) return;
        const passNames = names.get(pass);
        const parameter = passNames === undefined ? "" : `${ROW_PARAMETER}: ${passNames.rowType}`;
        const returns = pass.writes ? `typeof ${this.module.value(UNCHANGED)} | undefined` : "void";
        out.line("");
        out.line(`private readonly ${callback} = (${parameter}): ${returns} => {`);
        out.indented(() => {
            if (pass.writes) out.line(`let ${WROTE_LOCAL} = false;`);
            out.append(pass.lines.lines);
            if (pass === this.begin) {
                const [firstBegin] = pass.events;
                const tag = `new ${this.module.tagName}()`;
                out.line(`${this.module.value(COMMAND_BUFFER_OF)}(${THIS_WORLD}).addComponent(${ROW_PARAMETER}.${ENTITY_ROW_KEY}, ${tag});`, firstBegin);
            }
            if (pass.writes) out.line(`return ${WROTE_LOCAL} ? undefined : ${this.module.value(UNCHANGED)};`);
        });
        out.line("};");
    }
}
