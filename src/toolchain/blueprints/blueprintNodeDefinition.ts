import type {BlueprintValueType} from "../../engine/blueprints/blueprintValues";
import type {BlueprintImport, BlueprintTypeRole} from "./blueprintCatalog";
import type {BlueprintPin} from "./blueprintPins";

export type BlueprintPass = "begin" | "update";
export type FieldUse = "read" | "write" | "add" | "resource" | "entityRead" | "entityWrite" | "entityAdd";
export type FrameStateKind = "flag" | "count";

export interface BlueprintFieldOwner {
    readonly name: string;
    readonly role: BlueprintTypeRole;
    readonly source: BlueprintImport | undefined;
    readonly present: boolean;
}

export interface BlueprintFieldReference {
    readonly owner: BlueprintFieldOwner;
    readonly key: string;
    readonly type: BlueprintValueType;
}

export interface ComponentDefault {
    readonly key: string;
    readonly source: BlueprintFieldReference;
}

export interface CreatedComponent {
    readonly owner: BlueprintFieldOwner;
    readonly defaults: readonly ComponentDefault[];
}

export interface BlueprintExpression {
    readonly text: string;
    readonly atomic: boolean;
}

export interface CountRange {
    readonly fallback: number;
    readonly min: number;
    readonly max: number;
}

export interface NodeSetup {
    field(setting: string, use: FieldUse): BlueprintFieldReference | undefined;
    variable(setting: string): BlueprintFieldReference | undefined;
    component(setting: string): BlueprintFieldOwner | undefined;
    createdComponent(setting: string): CreatedComponent | undefined;
    action(setting: string): string | undefined;
    count(setting: string, range: CountRange): number | undefined;
}

export interface NodeSettings {
    field(setting: string): BlueprintFieldReference;
    variable(setting: string): BlueprintFieldReference;
    component(setting: string): BlueprintFieldOwner;
    createdComponent(setting: string): CreatedComponent;
    action(setting: string): string;
    count(setting: string): number;
}

export interface ModuleContext {
    value(name: BlueprintImport): string;
    type(name: BlueprintImport): string;
    constant(nameHint: string, text: string): string;
    moduleFunction(nameHint: string, lines: (name: string) => readonly string[]): string;
}

export interface DataContext extends ModuleContext {
    readonly settings: NodeSettings;
    readonly world: string;
    input(pin: string): BlueprintExpression;
    operand(pin: string): string;
    readField(field: BlueprintFieldReference): BlueprintExpression;
    selfEntity(): string;
    readEntityField(field: BlueprintFieldReference, entity: string): BlueprintExpression;
    lookup(owner: BlueprintFieldOwner): string;
    componentClass(owner: BlueprintFieldOwner): string;
    readOnly(): string;
}

export interface ExpressionContext extends DataContext {
    readonly output: string;
    scratch(nameHint: string, text: string): string;
}

export interface StatementContext extends DataContext {
    readonly nodeId: string;
    readonly sourcePath: string;
    line(text: string): void;
    indented(body: () => void): void;
    exec(pin: string): void;
    isLinked(pin: string): boolean;
    isGiven(pin: string): boolean;
    isRead(pin: string): boolean;
    writeTarget(field: BlueprintFieldReference): string;
    wrote(): void;
    local(nameHint: string): string;
    give(pin: string, expression: BlueprintExpression): void;
    commandBuffer(): string;
    ownAssetFields(): readonly BlueprintFieldReference[];
}

export interface EventContext extends ModuleContext {
    readonly settings: NodeSettings;
    readonly world: string;
    input(): string;
    actionReference(action: string): string;
    frameState(nameHint: string, kind: FrameStateKind, initializer: string): string;
}

export type EventTrigger =
    | {readonly kind: "always"}
    | {readonly kind: "flag"; readonly state: string}
    | {readonly kind: "count"; readonly state: string};

interface NodeDefinitionBase {
    readonly type: string;
    readonly title: string;
    readonly category: string;
    readonly settings: readonly string[];

    pins(setup: NodeSetup): readonly BlueprintPin[] | undefined;
}

export interface EventNodeDefinition extends NodeDefinitionBase {
    readonly kind: "event";
    readonly pass: BlueprintPass;

    emit(context: EventContext): EventTrigger;
}

export interface StatementNodeDefinition extends NodeDefinitionBase {
    readonly kind: "statement";

    emit(context: StatementContext): void;
}

export interface ExpressionNodeDefinition extends NodeDefinitionBase {
    readonly kind: "expression";

    emit(context: ExpressionContext): BlueprintExpression;
}

export type BlueprintNodeDefinition = EventNodeDefinition | StatementNodeDefinition | ExpressionNodeDefinition;

export const NO_SETTINGS: readonly string[] = [];

export function atomic(text: string): BlueprintExpression {
    return {text, atomic: true};
}

export function compound(text: string): BlueprintExpression {
    return {text, atomic: false};
}
