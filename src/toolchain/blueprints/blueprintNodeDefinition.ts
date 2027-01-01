import type {BlueprintFunction, BlueprintParameter} from "../../engine/blueprints/blueprintDocument";
import type {BlueprintValueType} from "../../engine/blueprints/blueprintValues";
import type {SceneJsonObject} from "../../engine/scene/sceneDocument";
import type {BlueprintCatalogFunction, BlueprintImport, BlueprintTypeRole} from "./blueprintCatalog";
import type {CustomEvent} from "./blueprintCustomEvents";
import type {BlueprintPin} from "./blueprintPins";

export type BlueprintPass = "begin" | "update";
export type FieldUse = "read" | "write" | "add" | "resource" | "resourceWrite" | "resourceAdd" | "entityRead" | "entityWrite" | "entityAdd";
export type FrameStateKind = "flag" | "count";
export type FrameOnlySource = "keys" | "ui" | "contacts" | "casts" | "sharedValues" | "valueChanges";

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

export interface RaisedEvent {
    readonly owner: BlueprintFieldOwner;
    readonly event: CustomEvent;
}

export interface NodeLabel {
    readonly title: string;
    readonly category: string;
}

export interface CountRange {
    readonly fallback: number;
    readonly min: number;
    readonly max: number;
}

export interface EntityFilter {
    readonly withComponents: readonly BlueprintFieldOwner[];
    readonly withoutComponents: readonly BlueprintFieldOwner[];
    readonly includeDisabled: boolean;
}

export interface SideEffect {
    receiverOf?(settings: NodeSettings): BlueprintFieldOwner;
}

export interface GhostSpawn {
    readonly prefabPin: string;
}

export interface NodeSetup {
    field(setting: string, use: FieldUse): BlueprintFieldReference | undefined;
    variable(setting: string): BlueprintFieldReference | undefined;
    component(setting: string): BlueprintFieldOwner | undefined;
    createdComponent(setting: string): CreatedComponent | undefined;
    action(setting: string): string | undefined;
    scene(setting: string): string | undefined;
    count(setting: string, range: CountRange): number | undefined;
    projectFunction(setting: string): BlueprintCatalogFunction | undefined;
    graphFunction(setting: string): BlueprintFunction | undefined;
    functionInputs(): readonly BlueprintParameter[] | undefined;
    functionOutputs(): readonly BlueprintParameter[] | undefined;
    customEvent(setting: string, parametersSetting: string): CustomEvent | undefined;
    raisedEvent(setting: string): RaisedEvent | undefined;
    entityFilter(withSetting: string, withoutSetting: string, includeDisabledSetting: string): EntityFilter | undefined;
}

export interface NodeSettings {
    field(setting: string): BlueprintFieldReference;
    variable(setting: string): BlueprintFieldReference;
    component(setting: string): BlueprintFieldOwner;
    createdComponent(setting: string): CreatedComponent;
    action(setting: string): string;
    scene(setting: string): string;
    count(setting: string): number;
    projectFunction(setting: string): BlueprintCatalogFunction;
    graphFunction(setting: string): BlueprintFunction;
    customEvent(setting: string): CustomEvent;
    raisedEvent(setting: string): RaisedEvent;
    entityFilter(withSetting: string): EntityFilter;
}

export interface ModuleContext {
    value(name: BlueprintImport): string;
    type(name: BlueprintImport): string;
    constant(nameHint: string, text: string): string;
    moduleFunction(nameHint: string, lines: (name: string) => readonly string[]): string;
}

export interface SystemContext extends ModuleContext {
    readonly world: string;
    readonly predicted: boolean;
    systemMember(nameHint: string, initializer: string): string;
    perTick(nameHint: string, type: string, initializer: string): string;
    ownComponent(): string;
    actionReference(action: string): string;
    predictionTick(): string;
}

export interface DataContext extends SystemContext {
    readonly nodeId: string;
    readonly settings: NodeSettings;
    isGiven(pin: string): boolean;
    input(pin: string): BlueprintExpression;
    operand(pin: string): string;
    readField(field: BlueprintFieldReference): BlueprintExpression;
    selfEntity(): string;
    readEntityField(field: BlueprintFieldReference, entity: string): BlueprintExpression;
    lookup(owner: BlueprintFieldOwner): string;
    componentClass(owner: BlueprintFieldOwner): string;
    readOnly(): string;
    entityQuery(filter: EntityFilter): string;
    componentOwner(source: BlueprintImport): BlueprintFieldOwner;
    readOwnComponent(owner: BlueprintFieldOwner, typeText: string): BlueprintExpression;
}

export interface ExpressionContext extends DataContext {
    readonly output: string;
    scratch(nameHint: string, text: string): string;
}

export interface StatementContext extends DataContext {
    readonly sourcePath: string;
    line(text: string): void;
    indented(body: () => void): void;
    exec(pin: string): void;
    isLinked(pin: string): boolean;
    isRead(pin: string): boolean;
    writeOwnField(field: BlueprintFieldReference, write: (target: string) => string): void;
    changedResource(field: BlueprintFieldReference): string;
    callsFunction(name: string): void;
    callsScript(): void;
    returnFromFunction(): void;
    local(nameHint: string): string;
    give(pin: string, expression: BlueprintExpression): void;
    commandBuffer(): string;
    ownAssetFields(): readonly BlueprintFieldReference[];
    traceRun(): void;
}

export interface EventContext extends SystemContext {
    readonly settings: NodeSettings;
    input(): string;
    readResource(field: BlueprintFieldReference): BlueprintExpression;
    frameState(nameHint: string, kind: FrameStateKind, initializer: string): string;
    frameValue(nameHint: string, type: string, initializer: string): string;
    rowEntity(): string;
    local(nameHint: string): string;
    customEventCalls(event: CustomEvent): string;
}

export interface EventOutput {
    readonly pin: string;
    readonly expression: BlueprintExpression;
}

export interface EventLoop {
    readonly idle: string;
    readonly head: string;
    readonly skip: string;
    readonly gives: readonly EventOutput[];
}

export type EventTrigger =
    | {readonly kind: "always"}
    | {readonly kind: "flag"; readonly state: string}
    | {readonly kind: "count"; readonly state: string}
    | ({readonly kind: "each"} & EventLoop);

interface NodeDefinitionBase {
    readonly type: string;
    readonly title: string;
    readonly category: string;
    readonly description?: string;
    readonly settings: readonly string[];
    readonly sideEffect?: SideEffect;
    readonly frameOnly?: FrameOnlySource;
    readonly ghostSpawn?: GhostSpawn;

    pins(setup: NodeSetup): readonly BlueprintPin[] | undefined;
    labelOf?(values: SceneJsonObject): NodeLabel | undefined;
    titleOf?(values: SceneJsonObject): string | undefined;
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
export const ALWAYS_A_SIDE_EFFECT: SideEffect = {};

export function atomic(text: string): BlueprintExpression {
    return {text, atomic: true};
}

export function compound(text: string): BlueprintExpression {
    return {text, atomic: false};
}
