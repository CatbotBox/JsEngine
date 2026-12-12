import {isBlueprintValue} from "../../engine/blueprints/blueprintValues";
import type {BlueprintValueType} from "../../engine/blueprints/blueprintValues";
import {
    BEFORE_TRANSLATION_GROUP,
    COMMAND_BUFFER_OF,
    ENTITIES_INCLUDING_DISABLED,
    ENTITY_TYPE,
    INCLUDING_DISABLED,
    INPUT_RESOURCE,
    NETWORK_ROLES,
    READONLY_VEC_TYPE,
    RESOLVE_INPUT_ACTIONS,
    RESOLVED_INPUT_ACTIONS_TYPE,
    SYSTEM_CLASS,
    SYSTEM_CTOR_TYPE,
    UNCHANGED,
    VEC2,
    VEC3,
} from "./blueprintEngineNames";
import {pinKey} from "./blueprintGraph";
import type {BlueprintGraph, ResolvedEvent, ResolvedNode} from "./blueprintGraph";
import {BlueprintLines} from "./blueprintLines";
import type {SourceLine} from "./blueprintLines";
import {vectorText} from "./blueprintModule";
import type {BlueprintModule} from "./blueprintModule";
import {BlueprintNames, identifierFrom, lowerFirst, optionalPropertyAccess, propertyAccess, propertyKey} from "./blueprintNames";
import {atomic, compound} from "./blueprintNodeDefinition";
import type {
    BlueprintExpression,
    BlueprintFieldOwner,
    BlueprintFieldReference,
    DataContext,
    EventContext,
    ExpressionContext,
    FrameStateKind,
    ModuleContext,
    StatementContext,
} from "./blueprintNodeDefinition";
import {ENTITY_ROW_KEY, PassEmitter, ROW_PARAMETER} from "./blueprintPass";
import type {RowEntry, RowMode} from "./blueprintPass";
import {EXEC_THEN, literalTypeOf} from "./blueprintPins";
import type {BlueprintPinType} from "./blueprintPins";
import type {BlueprintScope} from "./blueprintScope";
import {NO_STEPS_CONSTANT, NO_STEPS_VALUE} from "./nodes/input";

const OWNERS_MEMBER = "_owners";
const UNSTARTED_MEMBER = "_unstarted";
const ACTIONS_MEMBER = "_actions";
const BEGIN_CALLBACK = "_beginRow";
const UPDATE_CALLBACK = "_updateRow";
const RESOURCE_MEMBER_SUFFIX = "Resource";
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
const VEC2_LENGTH = 2;
const VEC3_LENGTH = 3;
const VECTOR_LENGTHS: Readonly<Record<"vec2" | "vec3", number>> = {vec2: VEC2_LENGTH, vec3: VEC3_LENGTH};
const SCALAR_FALLBACKS: Readonly<Record<"number" | "integer" | "boolean" | "string", string>> = {number: "0", integer: "0", boolean: "false", string: "\"\""};

interface FrameState {
    readonly member: string;
    readonly kind: FrameStateKind;
    readonly initializer: string;
    readonly nodeId: string;
}

interface ResourceUse {
    readonly member: string;
    readonly className: string;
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
    private readonly resources = new Map<string, ResourceUse>();
    private readonly frameStates: FrameState[] = [];
    private readonly actions: string[] = [];
    private inputUsed = false;
    private readonly moduleContext: ModuleContext;

    public constructor(private readonly module: BlueprintModule, private readonly scope: BlueprintScope, private readonly graph: BlueprintGraph) {
        this.moduleContext = {
            value: source => module.value(source),
            type: source => module.type(source),
            constant: (nameHint, text) => module.constant(nameHint, text),
            moduleFunction: (nameHint, lines) => module.moduleFunction(nameHint, lines),
        };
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
        const body = () => this.chain(pass, id, EXEC_THEN);
        switch (trigger.kind) {
            case "always":
                pass.runsEveryFrame = true;
                body();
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
        }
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
        definition.emit(this.statementContext(pass, resolved));
    }

    private eventContext(event: ResolvedEvent): EventContext {
        return {
            ...this.moduleContext,
            settings: event.settings,
            world: THIS_WORLD,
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
        };
    }

    private dataContext(pass: PassEmitter, resolved: ResolvedNode): DataContext {
        return {
            ...this.moduleContext,
            settings: resolved.settings,
            input: pin => this.inputExpression(pass, resolved, pin),
            operand: pin => parenthesized(this.inputExpression(pass, resolved, pin)),
            readField: field => this.readField(pass, field),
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
            line: text => pass.lines.line(text, id),
            indented: body => this.nested(pass, body),
            exec: pin => this.chain(pass, id, pin),
            isLinked: pin => this.graph.execTargets.has(pinKey(id, pin)),
            writeTarget: field => this.writeTarget(pass, field),
            wrote: () => this.wrote(pass, id),
        };
    }

    private nested(pass: PassEmitter, body: () => void): void {
        const wroteBefore = pass.wroteKnown;
        pass.lines.indented(body);
        pass.wroteKnown = wroteBefore;
    }

    private wrote(pass: PassEmitter, nodeId: string): void {
        if (pass.wroteKnown) return;
        pass.lines.line(`${WROTE_LOCAL} = true;`, nodeId);
        pass.wroteKnown = true;
    }

    private inputExpression(pass: PassEmitter, resolved: ResolvedNode, pin: string): BlueprintExpression {
        const source = this.graph.dataSources.get(pinKey(resolved.node.id, pin));
        if (source !== undefined) {
            const producer = this.graph.nodes.get(source.nodeId)!;
            const definition = producer.definition;
            if (definition.kind !== "expression") throw new Error(`${source.nodeId} gives data but is not an expression node`);
            return definition.emit(this.expressionContext(pass, producer, source.pin));
        }
        const declared = resolved.pins.get(pin);
        if (declared === undefined) throw new Error(`${resolved.node.type} has no pin named ${pin}`);
        const value = Object.hasOwn(resolved.node.values, pin) ? resolved.node.values[pin] : declared.fallback;
        return this.literal(declared.type, value);
    }

    private literal(type: BlueprintPinType, value: unknown): BlueprintExpression {
        const literalType = type === "any" ? literalTypeOf(value) : type;
        if (literalType === undefined || literalType === "exec" || !isBlueprintValue(literalType, value)) throw new Error(`${JSON.stringify(value)} is not a ${type} literal`);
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

    private readField(pass: PassEmitter, field: BlueprintFieldReference): BlueprintExpression {
        if (field.owner.role === "resource") return atomic(propertyAccess(`this.${this.resource(field.owner)}`, field.key));
        const entry = pass.row(field.owner);
        entry.readFields.set(field.key, field.type);
        const row = `${ROW_PARAMETER}.${entry.key}`;
        if (entry.mode !== "optional") return atomic(propertyAccess(row, field.key));
        return compound(`${optionalPropertyAccess(row, field.key)} ?? ${this.fallbackOf(field.type)}`);
    }

    private writeTarget(pass: PassEmitter, field: BlueprintFieldReference): string {
        if (!field.owner.present) throw new Error(`${field.owner.name} is not required, so its fields cannot be set`);
        const entry = pass.row(field.owner);
        entry.mode = "write";
        pass.writes = true;
        return propertyAccess(`${ROW_PARAMETER}.${entry.key}`, field.key);
    }

    private fallbackOf(type: BlueprintValueType): string {
        switch (type) {
            case "vec2":
                return this.module.constant("ZERO_VEC2", vectorText(this.module.value(VEC2), []));
            case "vec3":
                return this.module.constant("ZERO_VEC3", vectorText(this.module.value(VEC3), []));
            default:
                return SCALAR_FALLBACKS[type];
        }
    }

    private resource(owner: BlueprintFieldOwner): string {
        const known = this.resources.get(owner.name);
        if (known !== undefined) return known.member;
        const member = this.members.claim(`${MEMBER_PREFIX}${identifierFrom(lowerFirst(owner.name))}${RESOURCE_MEMBER_SUFFIX}`);
        this.resources.set(owner.name, {member, className: this.module.value(owner.source!)});
        return member;
    }

    private noSteps(): string {
        return this.module.constant(NO_STEPS_CONSTANT, NO_STEPS_VALUE);
    }

    private classOf(owner: BlueprintFieldOwner): string {
        return owner.source === undefined ? this.module.componentName : this.module.value(owner.source);
    }

    private rowSpecText(pass: PassEmitter): string {
        const groups = ROW_MODES.flatMap(mode => {
            const entries = pass.entriesIn(mode);
            return entries.length === 0 ? [] : [`${mode}: {${entries.map(entry => `${entry.key}: ${this.classOf(entry.owner)}`).join(LIST_SEPARATOR)}}`];
        });
        return `{${groups.join(LIST_SEPARATOR)}}`;
    }

    private fieldTypeText(type: BlueprintValueType): string {
        switch (type) {
            case "number":
            case "integer":
                return "number";
            case "vec2":
            case "vec3":
                return `${this.module.type(READONLY_VEC_TYPE)}<${VECTOR_LENGTHS[type]}>`;
            default:
                return type;
        }
    }

    private rowTypeOf(entry: RowEntry): string {
        if (entry.mode === "write") return this.classOf(entry.owner);
        const fields = [...entry.readFields].map(([key, type]) => `readonly ${propertyKey(key)}: ${this.fieldTypeText(type)}`).join("; ");
        return entry.mode === "optional" ? `{${fields}} | undefined` : `{${fields}}`;
    }

    private streamsRows(pass: PassEmitter): boolean {
        return pass === this.begin || pass.rows.size > 0;
    }

    private rowTypeLines(pass: PassEmitter, name: string): string[] {
        const members = [...pass.rows.values()].map(entry => `readonly ${entry.key}: ${this.rowTypeOf(entry)};`);
        if (pass.pass === "begin") members.push(`readonly ${ENTITY_ROW_KEY}: ${this.module.type(ENTITY_TYPE)};`);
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
        const withEntity = this.begin.hasEvents && !includeDisabled ? module.names.claim(WITH_ENTITY_HINT) : undefined;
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
        const beginOptions = this.begin.hasEvents && includeDisabled ? module.value(ENTITIES_INCLUDING_DISABLED) : withEntity;
        return {startedTag: this.begin.hasEvents, constants, rowTypes, system: this.systemLines(actionTable, beginOptions, names)};
    }

    private systemLines(actionTable: string | undefined, beginOptions: string | undefined, names: ReadonlyMap<PassEmitter, PassNames>): SourceLine[] {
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
            this.updateLines(out, beginOptions, names);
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
        if (actionTable !== undefined) out.line(`private ${ACTIONS_MEMBER}!: ${this.module.type(RESOLVED_INPUT_ACTIONS_TYPE)}<typeof ${actionTable}>;`);
        for (const resource of this.resources.values()) out.line(`private ${resource.member}!: ${resource.className};`);
        for (const state of this.frameStates) out.line(`private ${state.member} = ${state.kind === "flag" ? "false" : this.noSteps()};`, state.nodeId);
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
        for (const resource of this.resources.values()) lines.push(`this.requireResourceForUpdate(${resource.className});`);
        if (actionTable !== undefined) lines.push(`this.${ACTIONS_MEMBER} = ${this.module.value(RESOLVE_INPUT_ACTIONS)}(${THIS_WORLD}, ${actionTable});`);
        if (lines.length === 0) return;
        out.line("");
        out.line("protected override onCreate(): void {");
        out.indented(() => lines.forEach(line => out.line(line)));
        out.line("}");
    }

    private updateLines(out: BlueprintLines, beginOptions: string | undefined, names: ReadonlyMap<PassEmitter, PassNames>): void {
        const includeDisabled = this.scope.document.component.includeDisabled;
        out.line("");
        out.line("onUpdate(): void {");
        out.indented(() => {
            if (this.inputUsed) out.line(`const ${INPUT_LOCAL} = ${THIS_WORLD}.resources.get(${this.module.value(INPUT_RESOURCE)});`);
            for (const resource of this.resources.values()) out.line(`this.${resource.member} = ${THIS_WORLD}.resources.get(${resource.className});`);
            const begin = names.get(this.begin);
            if (begin !== undefined) out.line(`this.${UNSTARTED_MEMBER}.stream(${begin.rows}, ${beginOptions}).consume(this.${BEGIN_CALLBACK});`);
            for (const state of this.frameStates) out.line(`this.${state.member} = ${state.initializer};`, state.nodeId);
            if (!this.update.hasEvents) return;
            if (!this.update.runsEveryFrame) out.line(`if (${this.update.idleConditions.join(CONDITION_SEPARATOR)}) return;`);
            const update = names.get(this.update);
            if (update === undefined) {
                const count = includeDisabled ? "entityCountIncludingDisabled" : "enabledEntityCount";
                const none = this.module.constant(NO_OWNERS_HINT, NO_OWNERS_VALUE);
                out.line(`for (let remaining = this.${OWNERS_MEMBER}.${count}(); remaining > ${none}; remaining--) this.${UPDATE_CALLBACK}();`);
                return;
            }
            const options = includeDisabled ? `${LIST_SEPARATOR}${this.module.value(INCLUDING_DISABLED)}` : "";
            out.line(`this.${OWNERS_MEMBER}.stream(${update.rows}${options}).consume(this.${UPDATE_CALLBACK});`);
        });
        out.line("}");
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
