import {FieldAccess} from "./blueprintAccess";
import {BodyEmitter} from "./blueprintBody";
import type {OwnFieldWrite} from "./blueprintBody";
import {
    COMMAND_BUFFER_OF,
    COMPONENT_LOOKUP,
    ENTITIES_INCLUDING_DISABLED,
    ENTITY_TYPE,
    INCLUDING_DISABLED,
    INPUT_RESOURCE,
    INTERPOLATED_GHOST,
    NETWORK_ROLES,
    PREDICTION_TICK,
    RESOLVE_INPUT_ACTIONS,
    RESOLVED_INPUT_ACTIONS_TYPE,
    SYSTEM_CLASS,
    SYSTEM_CTOR_TYPE,
    UNCHANGED,
} from "./blueprintEngineNames";
import {pinKey} from "./blueprintGraph";
import type {BlueprintGraph, ResolvedEvent, ResolvedNode} from "./blueprintGraph";
import {BlueprintLines} from "./blueprintLines";
import type {SourceLine} from "./blueprintLines";
import type {BlueprintModule} from "./blueprintModule";
import {BlueprintNames, identifierFrom, propertyAccess, propertyKey} from "./blueprintNames";
import type {
    BlueprintExpression,
    BlueprintFieldOwner,
    BlueprintFieldReference,
    EntityFilter,
    EventContext,
    EventLoop,
    FrameStateKind,
} from "./blueprintNodeDefinition";
import {ENTITY_ROW_KEY, PassEmitter, ROW_PARAMETER} from "./blueprintPass";
import type {RowMode} from "./blueprintPass";
import {EXEC_THEN} from "./blueprintPins";
import {graphSystemGroupOf} from "./blueprintPrediction";
import {queryArgumentsText, queryNameHint} from "./blueprintQueryText";
import type {BlueprintProblems} from "./blueprintProblems";
import type {BlueprintScope} from "./blueprintScope";
import type {BlueprintTraceLines} from "./blueprintTraceLines";
import {NO_STEPS_CONSTANT, NO_STEPS_VALUE} from "./nodes/input";

const OWNERS_MEMBER = "_owners";
const UNSTARTED_MEMBER = "_unstarted";
const ACTIONS_MEMBER = "_actions";
const PREDICTION_TICK_MEMBER = "_predictionTick";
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
const KEY_SEPARATOR = "\0";
const QUERY_SUFFIX = "Query";
const CREATE_HEAD = "protected override onCreate(): void {";
const NO_CREATE_PLACE: CreatePlace = {line: 0, hasCreate: false};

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
    readonly createPlace: CreatePlace;
}

interface CreatePlace {
    readonly line: number;
    readonly hasCreate: boolean;
}

export function systemDeclaring(lines: readonly SourceLine[], {line, hasCreate}: CreatePlace, declaration: string): SourceLine[] {
    const added = new BlueprintLines();
    added.indented(() => {
        if (hasCreate) {
            added.indented(() => added.line(declaration));
            return;
        }
        added.line("");
        added.line(CREATE_HEAD);
        added.indented(() => added.line(declaration));
        added.line("}");
    });
    return [...lines.slice(0, line), ...added.lines, ...lines.slice(line)];
}

export class SystemEmitter extends BodyEmitter {
    private readonly members = new BlueprintNames([OWNERS_MEMBER, UNSTARTED_MEMBER, ACTIONS_MEMBER, PREDICTION_TICK_MEMBER, BEGIN_CALLBACK, UPDATE_CALLBACK]);
    private readonly begin = new PassEmitter("begin");
    private readonly update = new PassEmitter("update");
    private readonly access: FieldAccess;
    private readonly frameStates: FrameState[] = [];
    private readonly frameValues = new Map<string, FrameValue>();
    private readonly tickValues = new Map<string, FrameValue>();
    private readonly systemMembers = new Map<string, SystemMember>();
    private readonly actions: string[] = [];
    private createPlace = NO_CREATE_PLACE;
    private inputUsed = false;
    private predictionTickUsed = false;

    public constructor(module: BlueprintModule, scope: BlueprintScope, graph: BlueprintGraph, problems: BlueprintProblems, trace: BlueprintTraceLines) {
        super(module, scope, graph, problems, trace);
        this.access = new FieldAccess(module, this.members);
    }

    protected world(): string {
        return THIS_WORLD;
    }

    protected readField(pass: PassEmitter, field: BlueprintFieldReference): BlueprintExpression {
        return this.access.readField(pass, field);
    }

    protected selfEntity(pass: PassEmitter): string {
        pass.usesEntity = true;
        return `${ROW_PARAMETER}.${ENTITY_ROW_KEY}`;
    }

    protected readEntityField(field: BlueprintFieldReference, entity: string): BlueprintExpression {
        return this.access.readEntityField(field, entity);
    }

    protected lookup(owner: BlueprintFieldOwner): string {
        return this.access.lookup(owner);
    }

    protected componentClass(owner: BlueprintFieldOwner): string {
        return this.access.classOf(owner);
    }

    protected readOnly(): string {
        return this.access.readOnly();
    }

    protected writeOwnField(pass: PassEmitter, nodeId: string, field: BlueprintFieldReference, write: OwnFieldWrite): void {
        const target = this.access.writeTarget(pass, field);
        pass.lines.line(write(target), nodeId);
        this.wrote(pass, nodeId);
    }

    protected returnFromFunction(_pass: PassEmitter, resolved: ResolvedNode): void {
        throw new Error(`${resolved.node.id} returns from a function inside the graph's system`);
    }

    protected systemMember(nodeId: string, nameHint: string, initializer: string): string {
        const key = `${nameHint}${KEY_SEPARATOR}${initializer}`;
        const known = this.systemMembers.get(key);
        if (known !== undefined) return `this.${known.member}`;
        const member = this.members.claim(`${MEMBER_PREFIX}${identifierFrom(nameHint)}`);
        this.systemMembers.set(key, {member, initializer, nodeId});
        return `this.${member}`;
    }

    protected perTick(nodeId: string, nameHint: string, type: string, initializer: string): string {
        return this.assignedValue(this.tickValues, nodeId, nameHint, type, initializer);
    }

    protected actionReference(action: string): string {
        if (!this.actions.includes(action)) this.actions.push(action);
        return propertyAccess(`this.${ACTIONS_MEMBER}`, action);
    }

    protected predictionTick(): string {
        this.predictionTickUsed = true;
        return `this.${PREDICTION_TICK_MEMBER}`;
    }

    protected readOwnComponent(pass: PassEmitter, owner: BlueprintFieldOwner, typeText: string): BlueprintExpression {
        return this.access.readComponent(pass, owner, typeText);
    }

    protected entityQuery(nodeId: string, filter: EntityFilter): string {
        const initializer = `this.createEntityQuery(${queryArgumentsText(filter, owner => this.access.classOf(owner))})`;
        return this.systemMember(nodeId, queryNameHint(filter, QUERY_SUFFIX), initializer);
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

    private eventContext(event: ResolvedEvent): EventContext {
        const pass = event.definition.pass === "begin" ? this.begin : this.update;
        return {
            ...this.systemContext(event.node.id),
            settings: event.settings,
            input: () => {
                this.inputUsed = true;
                return INPUT_LOCAL;
            },
            readResource: field => this.readAnyField(pass, field),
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
            customEventCalls: custom => {
                const calls = this.module.customEventCalls(custom, THIS_WORLD);
                return this.frameValue(event.node.id, calls.nameHint, calls.type, calls.initializer);
            },
        };
    }

    private frameValue(nodeId: string, nameHint: string, type: string, initializer: string): string {
        return this.assignedValue(this.frameValues, nodeId, nameHint, type, initializer);
    }

    private assignedValue(values: Map<string, FrameValue>, nodeId: string, nameHint: string, type: string, initializer: string): string {
        const key = `${nameHint}${KEY_SEPARATOR}${initializer}`;
        const known = values.get(key);
        if (known !== undefined) return `this.${known.member}`;
        const member = this.members.claim(`${MEMBER_PREFIX}${identifierFrom(nameHint)}`);
        values.set(key, {member, type, initializer, nodeId});
        return `this.${member}`;
    }

    private wrote(pass: PassEmitter, nodeId: string): void {
        if (pass.wroteKnown) return;
        pass.lines.line(`${WROTE_LOCAL} = true;`, nodeId);
        pass.wroteKnown = true;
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
        return {startedTag: this.begin.hasEvents, constants, rowTypes, system: this.systemLines(actionTable, entityOptions, names), createPlace: this.createPlace};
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
            out.indented(() => out.line(`return ${module.value(graphSystemGroupOf(settings))};`));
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
            this.queueKeepingLines(out);
            this.updateLines(out, entityOptions, names);
            this.callbackLines(out, this.begin, BEGIN_CALLBACK, names);
            this.callbackLines(out, this.update, UPDATE_CALLBACK, names);
        });
        out.line("}");
        return [...out.lines];
    }

    private fieldLines(out: BlueprintLines, actionTable: string | undefined): void {
        if (this.update.hasEvents) out.line(`private readonly ${OWNERS_MEMBER} = this.createEntityQuery(${this.ownersQueryText([])});`);
        if (this.begin.hasEvents) out.line(`private readonly ${UNSTARTED_MEMBER} = this.createEntityQuery(${this.ownersQueryText([this.module.tagName])});`);
        for (const lookup of this.access.lookups.values()) out.line(`private readonly ${lookup.member} = new ${this.module.value(COMPONENT_LOOKUP)}(this, ${lookup.className});`);
        for (const member of this.systemMembers.values()) out.line(`private readonly ${member.member} = ${member.initializer};`, member.nodeId);
        if (actionTable !== undefined) out.line(`private ${ACTIONS_MEMBER}!: ${this.module.type(RESOLVED_INPUT_ACTIONS_TYPE)}<typeof ${actionTable}>;`);
        for (const resource of this.access.resources.values()) out.line(`private ${resource.member}!: ${resource.className};`);
        if (this.predictionTickUsed) out.line(`private ${PREDICTION_TICK_MEMBER}!: ${this.module.type(PREDICTION_TICK)};`);
        for (const state of this.frameStates) out.line(`private ${state.member} = ${state.kind === "flag" ? "false" : this.noSteps()};`, state.nodeId);
        for (const value of [...this.tickValues.values(), ...this.frameValues.values()]) out.line(`private ${value.member}!: ${value.type};`, value.nodeId);
    }

    private ownersQueryText(excluded: readonly string[]): string {
        const without = this.predicted ? [...excluded, this.module.value(INTERPOLATED_GHOST)] : excluded;
        const owners = `[${this.module.componentName}]`;
        return without.length === 0 ? owners : `${owners}${LIST_SEPARATOR}[${without.join(LIST_SEPARATOR)}]`;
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
        this.createPlace = {line: out.lines.length, hasCreate: false};
        if (lines.length === 0) return;
        out.line("");
        out.line(CREATE_HEAD);
        this.createPlace = {line: out.lines.length, hasCreate: true};
        out.indented(() => lines.forEach(line => out.line(line)));
        out.line("}");
    }

    private queueKeepingLines(out: BlueprintLines): void {
        const lines = this.module.eventQueueSystemLines();
        if (lines.length === 0) return;
        out.line("");
        lines.forEach(line => out.line(line));
    }

    private updateLines(out: BlueprintLines, entityOptions: string | undefined, names: ReadonlyMap<PassEmitter, PassNames>): void {
        const includeDisabled = this.scope.document.component.includeDisabled;
        out.line("");
        out.line("onUpdate(): void {");
        out.indented(() => {
            out.line(this.trace.resolve(this.scope.document.component.name, this.scope.path));
            if (this.predictionTickUsed) out.line(`this.${PREDICTION_TICK_MEMBER} = ${THIS_WORLD}.resources.get(${this.module.value(PREDICTION_TICK)});`);
            if (this.inputUsed) out.line(`const ${INPUT_LOCAL} = ${THIS_WORLD}.resources.get(${this.module.value(INPUT_RESOURCE)});`);
            for (const resource of this.access.resources.values()) out.line(`this.${resource.member} = ${THIS_WORLD}.resources.get(${resource.className});`);
            for (const value of this.tickValues.values()) out.line(`this.${value.member} = ${value.initializer};`, value.nodeId);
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

    private startingOnceLine(out: BlueprintLines, pass: PassEmitter): void {
        const [firstBegin] = pass.events;
        const unchanged = pass.writes ? ` ${this.module.value(UNCHANGED)}` : "";
        out.line(`if (${this.module.value(COMMAND_BUFFER_OF)}(${THIS_WORLD}).hasPendingWrite(${ROW_PARAMETER}.${ENTITY_ROW_KEY}, ${this.module.tagName})) return${unchanged};`, firstBegin);
    }

    private callbackLines(out: BlueprintLines, pass: PassEmitter, callback: string, names: ReadonlyMap<PassEmitter, PassNames>): void {
        if (!pass.hasEvents) return;
        const passNames = names.get(pass);
        const parameter = passNames === undefined ? "" : `${ROW_PARAMETER}: ${passNames.rowType}`;
        const returns = pass.writes ? `typeof ${this.module.value(UNCHANGED)} | undefined` : "void";
        out.line("");
        out.line(`private readonly ${callback} = (${parameter}): ${returns} => {`);
        out.indented(() => {
            if (pass === this.begin && this.predicted) this.startingOnceLine(out, pass);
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
