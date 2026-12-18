import type {BlueprintFunction, BlueprintParameter} from "../../engine/blueprints/blueprintDocument";
import {isBlueprintAssetType} from "../../engine/blueprints/blueprintValues";
import type {BlueprintValueType} from "../../engine/blueprints/blueprintValues";
import {FieldAccess} from "./blueprintAccess";
import type {MemberUse} from "./blueprintAccess";
import {BodyEmitter} from "./blueprintBody";
import type {OwnFieldWrite} from "./blueprintBody";
import {COMPONENT_LOOKUP, ENTITY_TYPE, TRY_GET_COMPONENT_FOR_WRITE, WORLD_QUERIES, WORLD_TYPE} from "./blueprintEngineNames";
import {pinKey} from "./blueprintGraph";
import type {BlueprintGraph, ResolvedNode} from "./blueprintGraph";
import {ENTITY_PARAMETER, FUNCTION_ENTRY_NODE_TYPE, WORLD_PARAMETER} from "./blueprintInteropNames";
import {BlueprintLines} from "./blueprintLines";
import type {SourceLine} from "./blueprintLines";
import type {BlueprintModule} from "./blueprintModule";
import {BlueprintNames, identifierFrom, lowerFirst, optionalPropertyAccess, propertyAccess, propertyKey} from "./blueprintNames";
import {atomic} from "./blueprintNodeDefinition";
import type {BlueprintExpression, BlueprintFieldOwner, BlueprintFieldReference, EntityFilter} from "./blueprintNodeDefinition";
import {PassEmitter} from "./blueprintPass";
import {queryArgumentsText, queryNameHint} from "./blueprintQueryText";
import type {BlueprintProblems} from "./blueprintProblems";
import type {BlueprintScope} from "./blueprintScope";
import type {BlueprintTraceLines} from "./blueprintTraceLines";

const LOOKUP_SUFFIX = "Lookup";
const NO_ASSET = "undefined";
const NO_RESULT = "void";
const UNEMITTED = "undefined";
const EXPORTED_PREFIX = "export ";
const RETURN_KEYWORD = "return";
const LIST_SEPARATOR = ", ";
const MEMBER_SEPARATOR = "; ";
const QUERIES_SUFFIX = "Queries";

export class FunctionEmitter extends BodyEmitter {
    private readonly pass = new PassEmitter("update");
    private readonly access: FieldAccess;
    private readonly lookups = new Map<string, MemberUse>();
    private returnedAtTop = false;

    public constructor(module: BlueprintModule, scope: BlueprintScope, graph: BlueprintGraph, problems: BlueprintProblems, trace: BlueprintTraceLines, private readonly graphFunction: BlueprintFunction) {
        super(module, scope, graph, problems, trace);
        this.access = new FieldAccess(module, new BlueprintNames());
    }

    protected world(): string {
        return WORLD_PARAMETER;
    }

    protected systemMember(nodeId: string): string {
        const type = this.graph.nodes.get(nodeId)?.node.type ?? nodeId;
        this.problems.node(nodeId, type, `${type} needs the graph's system, so it works in the event graph, not in the function ${this.graphFunction.name}`);
        return UNEMITTED;
    }

    protected readField(_pass: PassEmitter, field: BlueprintFieldReference): BlueprintExpression {
        if (field.owner.role === "resource") return atomic(propertyAccess(`${WORLD_PARAMETER}.resources.get(${this.access.classOf(field.owner)})`, field.key));
        return this.readEntityField(field, ENTITY_PARAMETER);
    }

    protected selfEntity(): string {
        return ENTITY_PARAMETER;
    }

    protected readEntityField(field: BlueprintFieldReference, entity: string): BlueprintExpression {
        const component = `${this.lookup(field.owner)}.tryGetComponent(${entity}, ${this.access.readOnly()})`;
        return this.access.withFallback(optionalPropertyAccess(component, field.key), field.type);
    }

    protected lookup(owner: BlueprintFieldOwner): string {
        const known = this.lookups.get(owner.name);
        if (known !== undefined) return known.member;
        const member = this.module.names.claim(`${identifierFrom(lowerFirst(owner.name))}${LOOKUP_SUFFIX}`);
        this.lookups.set(owner.name, {member, className: this.access.classOf(owner)});
        return member;
    }

    protected componentClass(owner: BlueprintFieldOwner): string {
        return this.access.classOf(owner);
    }

    protected readOnly(): string {
        return this.access.readOnly();
    }

    protected writeOwnField(pass: PassEmitter, nodeId: string, field: BlueprintFieldReference, write: OwnFieldWrite): void {
        const target = this.module.names.claim(identifierFrom(lowerFirst(field.owner.name)));
        pass.lines.line(`const ${target} = ${this.module.value(TRY_GET_COMPONENT_FOR_WRITE)}(${this.lookup(field.owner)}, ${ENTITY_PARAMETER});`, nodeId);
        pass.lines.line(`if (${target} !== undefined) ${write(propertyAccess(target, field.key))}`, nodeId);
    }

    protected returnFromFunction(pass: PassEmitter, resolved: ResolvedNode): void {
        const values = this.graphFunction.outputs.map(output => this.tracedAndPlainInput(pass, resolved, output.name));
        for (const line of this.returnLines(values.map(value => value.traced.text), values.map(value => value.plain.text))) pass.lines.line(line, resolved.node.id);
        if (this.atTop) this.returnedAtTop = true;
    }

    protected entityQuery(_nodeId: string, filter: EntityFilter): string {
        const initializer = `new ${this.module.value(WORLD_QUERIES)}(${queryArgumentsText(filter, owner => this.access.classOf(owner))})`;
        return `${this.module.constant(queryNameHint(filter, QUERIES_SUFFIX), initializer)}.of(${WORLD_PARAMETER})`;
    }

    private returnLines(tracedValues: readonly string[], plainValues: readonly string[]): string[] {
        if (this.graphFunction.outputs.length === 0) return [this.trace.leaveFunction(), `${RETURN_KEYWORD};`];
        return [`${RETURN_KEYWORD} ${this.trace.returned(this.returnedText(tracedValues), this.returnedText(plainValues))};`];
    }

    public emit(): SourceLine[] {
        const entry = [...this.graph.nodes.values()].find(resolved => resolved.node.type === FUNCTION_ENTRY_NODE_TYPE);
        if (entry === undefined || entry.definition.kind !== "statement") throw new Error(`the function ${this.graphFunction.name} has no ${FUNCTION_ENTRY_NODE_TYPE} node`);
        const pass = this.pass, entryId = entry.node.id, definition = entry.definition;
        pass.inScope(() => {
            for (const input of this.graphFunction.inputs) pass.give(pinKey(entryId, input.name), atomic(input.name));
            pass.lines.line(this.trace.ran(entryId), entryId);
            definition.emit(this.statementContext(pass, entry));
        });
        const out = new BlueprintLines();
        out.line(this.headText(), entryId);
        out.indented(() => {
            out.line(this.trace.enterFunction(this.scope.document.component.name, this.scope.path), entryId);
            for (const lookup of this.lookups.values()) out.line(`const ${lookup.member} = new ${this.module.value(COMPONENT_LOOKUP)}(${WORLD_PARAMETER}, ${lookup.className});`);
            out.append(pass.lines.lines);
            if (!this.returnedAtTop) for (const line of this.fallThroughLines()) out.line(line);
        });
        out.line("}");
        return [...out.lines];
    }

    private headText(): string {
        const {name, exported, inputs} = this.graphFunction;
        const parameters = [`${WORLD_PARAMETER}: ${this.module.type(WORLD_TYPE)}`, `${ENTITY_PARAMETER}: ${this.module.type(ENTITY_TYPE)}`, ...inputs.map(input => this.parameterText(input))];
        return `${exported ? EXPORTED_PREFIX : ""}function ${name}(${parameters.join(LIST_SEPARATOR)}): ${this.resultTypeText()} {`;
    }

    private parameterText(parameter: BlueprintParameter): string {
        return `${parameter.name}: ${this.module.valueTypeText(parameter.type)}`;
    }

    private resultTypeText(): string {
        const {outputs} = this.graphFunction;
        if (outputs.length === 0) return NO_RESULT;
        if (outputs.length === 1) return this.module.valueTypeText(outputs[0].type);
        return `{${outputs.map(output => `readonly ${this.parameterText(output)}`).join(MEMBER_SEPARATOR)}}`;
    }

    private returnedText(values: readonly string[]): string {
        const {outputs} = this.graphFunction;
        if (outputs.length === 1) return values[0];
        return `{${outputs.map((output, index) => `${propertyKey(output.name)}: ${values[index]}`).join(LIST_SEPARATOR)}}`;
    }

    private fallThroughLines(): string[] {
        const {outputs} = this.graphFunction;
        if (outputs.length === 0) return [this.trace.leaveFunction()];
        const defaults = outputs.map(output => this.defaultOf(output.type));
        return this.returnLines(defaults, defaults);
    }

    private defaultOf(type: BlueprintValueType): string {
        return isBlueprintAssetType(type) ? NO_ASSET : this.access.fallbackOf(type);
    }
}
