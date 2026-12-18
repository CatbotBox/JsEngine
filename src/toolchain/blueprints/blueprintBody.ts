import {isBlueprintValue} from "../../engine/blueprints/blueprintValues";
import {COMMAND_BUFFER_OF, VEC2, VEC3} from "./blueprintEngineNames";
import {pinKey} from "./blueprintGraph";
import type {BlueprintGraph, PinEnd, ResolvedNode} from "./blueprintGraph";
import {vectorText} from "./blueprintModule";
import type {BlueprintModule} from "./blueprintModule";
import {atomic, compound} from "./blueprintNodeDefinition";
import type {
    BlueprintExpression,
    BlueprintFieldOwner,
    BlueprintFieldReference,
    DataContext,
    EntityFilter,
    ExpressionContext,
    StatementContext,
    SystemContext,
} from "./blueprintNodeDefinition";
import type {PassEmitter} from "./blueprintPass";
import {literalTypeOf, PENDING_ENTITY} from "./blueprintPins";
import type {BlueprintPinType} from "./blueprintPins";
import type {BlueprintProblems} from "./blueprintProblems";
import type {BlueprintScope} from "./blueprintScope";
import type {BlueprintTraceLines} from "./blueprintTraceLines";

export type OwnFieldWrite = (target: string) => string;

export interface TracedAndPlain {
    readonly traced: BlueprintExpression;
    readonly plain: BlueprintExpression;
}

const UNRESOLVED_OUTPUT = "undefined";
const TOP_DEPTH = 0;

export function parenthesized(expression: BlueprintExpression): string {
    return expression.atomic ? expression.text : `(${expression.text})`;
}

export abstract class BodyEmitter {
    private readonly reportedReads = new Set<string>();
    private tracing = false;
    private depth = TOP_DEPTH;

    protected constructor(
        protected readonly module: BlueprintModule,
        protected readonly scope: BlueprintScope,
        protected readonly graph: BlueprintGraph,
        protected readonly problems: BlueprintProblems,
        protected readonly trace: BlueprintTraceLines,
    ) {
    }

    protected abstract world(): string;

    protected abstract systemMember(nodeId: string, nameHint: string, initializer: string): string;

    protected abstract readField(pass: PassEmitter, field: BlueprintFieldReference): BlueprintExpression;

    protected abstract selfEntity(pass: PassEmitter): string;

    protected abstract readEntityField(field: BlueprintFieldReference, entity: string): BlueprintExpression;

    protected abstract lookup(owner: BlueprintFieldOwner): string;

    protected abstract componentClass(owner: BlueprintFieldOwner): string;

    protected abstract readOnly(): string;

    protected abstract writeOwnField(pass: PassEmitter, nodeId: string, field: BlueprintFieldReference, write: OwnFieldWrite): void;

    protected abstract returnFromFunction(pass: PassEmitter, resolved: ResolvedNode): void;

    protected abstract entityQuery(nodeId: string, filter: EntityFilter): string;

    protected get atTop(): boolean {
        return this.depth === TOP_DEPTH;
    }

    protected systemContext(nodeId: string): SystemContext {
        const module = this.module;
        return {
            value: source => module.value(source),
            type: source => module.type(source),
            constant: (nameHint, text) => module.constant(nameHint, text),
            moduleFunction: (nameHint, lines) => module.moduleFunction(nameHint, lines),
            world: this.world(),
            systemMember: (nameHint, initializer) => this.systemMember(nodeId, nameHint, initializer),
            ownComponent: () => module.componentName,
        };
    }

    protected dataContext(pass: PassEmitter, resolved: ResolvedNode): DataContext {
        return {
            ...this.systemContext(resolved.node.id),
            settings: resolved.settings,
            input: pin => this.inputExpression(pass, resolved, pin),
            operand: pin => parenthesized(this.inputExpression(pass, resolved, pin)),
            readField: field => this.readField(pass, field),
            selfEntity: () => this.selfEntity(pass),
            readEntityField: (field, entity) => this.readEntityField(field, entity),
            lookup: owner => this.lookup(owner),
            componentClass: owner => this.componentClass(owner),
            readOnly: () => this.readOnly(),
            entityQuery: filter => this.entityQuery(resolved.node.id, filter),
        };
    }

    protected expressionContext(pass: PassEmitter, resolved: ResolvedNode, output: string): ExpressionContext {
        return {
            ...this.dataContext(pass, resolved),
            output,
            scratch: (nameHint, text) => this.module.nodeConstant(resolved.node.id, nameHint, text),
        };
    }

    protected statementContext(pass: PassEmitter, resolved: ResolvedNode): StatementContext {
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
            writeOwnField: (field, write) => this.writeOwnField(pass, id, field, write),
            returnFromFunction: () => this.returnFromFunction(pass, resolved),
            local: nameHint => this.module.names.claim(nameHint),
            give: (pin, expression) => pass.give(pinKey(id, pin), expression),
            commandBuffer: () => `${this.module.value(COMMAND_BUFFER_OF)}(${this.world()})`,
            ownAssetFields: () => this.scope.ownAssetFields.map(field => ({owner: this.scope.ownOwner, key: field.key, type: field.type})),
            traceRun: () => pass.lines.line(this.trace.ran(id), id),
        };
    }

    protected chain(pass: PassEmitter, nodeId: string, pin: string): void {
        const target = this.graph.execTargets.get(pinKey(nodeId, pin));
        if (target === undefined) return;
        const resolved = this.graph.nodes.get(target.nodeId)!;
        const definition = resolved.definition;
        if (definition.kind !== "statement") throw new Error(`${target.nodeId} continues execution but is not a statement node`);
        pass.lines.line(this.trace.ran(target.nodeId), target.nodeId);
        definition.emit(this.statementContext(pass, resolved));
    }

    protected nested(pass: PassEmitter, body: () => void): void {
        const wroteBefore = pass.wroteKnown;
        this.depth++;
        try {
            pass.lines.indented(() => pass.inScope(body));
        } finally {
            this.depth--;
        }
        pass.wroteKnown = wroteBefore;
    }

    protected inputExpression(pass: PassEmitter, resolved: ResolvedNode, pin: string): BlueprintExpression {
        const input = pinKey(resolved.node.id, pin);
        const source = this.graph.dataSources.get(input);
        if (source !== undefined) {
            const producer = this.graph.nodes.get(source.nodeId)!;
            const definition = producer.definition;
            if (definition.kind !== "expression") return this.statementOutput(pass, {nodeId: resolved.node.id, pin}, source);
            const emitted = definition.emit(this.expressionContext(pass, producer, source.pin));
            return this.tracing ? this.trace.pureValue(source.nodeId, source.pin, emitted.text, resolved.node.id) : emitted;
        }
        const literalAsset = this.graph.literalAssets.get(input);
        if (literalAsset !== undefined) return this.readField(pass, literalAsset);
        const declared = resolved.pins.get(pin);
        if (declared === undefined) throw new Error(`${resolved.node.type} has no pin named ${pin}`);
        const value = Object.hasOwn(resolved.node.values, pin) ? resolved.node.values[pin] : declared.fallback;
        return this.literal(declared.type, value);
    }

    protected guardedInput(pass: PassEmitter, resolved: ResolvedNode, pin: string): BlueprintExpression {
        const {traced, plain} = this.tracedAndPlainInput(pass, resolved, pin);
        return traced.text === plain.text ? plain : this.trace.guarded(traced, plain);
    }

    protected tracedAndPlainInput(pass: PassEmitter, resolved: ResolvedNode, pin: string): TracedAndPlain {
        const plain = this.inputExpression(pass, resolved, pin);
        this.tracing = true;
        try {
            return {traced: this.inputExpression(pass, resolved, pin), plain};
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
}
