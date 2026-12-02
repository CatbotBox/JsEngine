import type {Component, ComponentCtor, Entity, World} from "@jsengine/engine/core";
import {TextColor} from "@jsengine/engine/rendering";
import type {SceneJsonValue} from "@jsengine/engine/scene";
import {UiBox, UiButton, UiFocus, UiState} from "@jsengine/engine/ui";
import type {EditorFieldDescription, EditorFieldValue} from "../../editorProtocol";
import type {DragPayload} from "../../model/editorWorkspace";
import type {RotationEulerCache} from "../../model/rotationEulerCache";
import type {InspectedField} from "../../model/vectorFieldValues";
import type {InspectorServices} from "./inspectorServices";

export {fillWidth} from "./dialogTree";

export type DrawerEvent = "change" | "submit" | "click";

export type DrawerEdit =
    | {readonly kind: "values", readonly after: readonly SceneJsonValue[], readonly stored?: (values: readonly EditorFieldValue[]) => void}
    | {readonly kind: "invalid", readonly reason: string}
    | {readonly kind: "later", readonly edit: Promise<DrawerEdit | undefined>};

export interface InspectorDrawer {
    readonly widgets: readonly Entity[];
    readonly coalesces: boolean;

    show(values: readonly EditorFieldValue[]): boolean;

    editing(): boolean;

    edited(target: Entity, event: DrawerEvent, values: readonly EditorFieldValue[]): DrawerEdit | undefined;

    dropped?(target: Entity, drag: DragPayload, values: readonly EditorFieldValue[]): DrawerEdit | undefined;

    update?(): void;

    gestureEnded?(): void;
}

export interface DrawerContext {
    readonly world: World;
    readonly field: EditorFieldDescription;
    readonly inspected: InspectedField;
    readonly rotations: RotationEulerCache;
    readonly services: InspectorServices;

    entityName(entity: Entity): string | null | undefined;

    siblingValues(key: string): readonly EditorFieldValue[] | undefined;

    spawn(name: string, components: readonly Component[]): Entity;
}

export type DrawerFactory = (context: DrawerContext) => InspectorDrawer;

export const NO_EDIT = undefined;
export const COALESCES = true;
export const SEPARATE_STEPS = false;

const FIELD_BACKGROUND_PALETTE_INDEX = 236;
const FOCUSED_FIELD_BACKGROUND_PALETTE_INDEX = 238;
const FIELD_BACKGROUND = TextColor.palette(FIELD_BACKGROUND_PALETTE_INDEX);
const FOCUSED_FIELD_BACKGROUND = TextColor.palette(FOCUSED_FIELD_BACKGROUND_PALETTE_INDEX);
const NO_PADDING = 0;

export function valuesEdit(after: readonly SceneJsonValue[], stored?: (values: readonly EditorFieldValue[]) => void): DrawerEdit {
    return stored === undefined ? {kind: "values", after} : {kind: "values", after, stored};
}

export function laterEdit(edit: Promise<DrawerEdit | undefined>): DrawerEdit {
    return {kind: "later", edit};
}

export function invalidEdit(reason: string): DrawerEdit {
    return {kind: "invalid", reason};
}

export function sameValueForAll(values: readonly EditorFieldValue[], value: SceneJsonValue): SceneJsonValue[] {
    return values.map(() => value);
}

export function widgetOf<T extends Component>(world: World, entity: Entity, ctor: ComponentCtor<T>): T | undefined {
    const entityManager = world.entityManager;
    return entityManager.exists(entity) ? entityManager.getComponent<T>(entity, ctor) : undefined;
}

export function markedWidgetOf<T extends Component>(world: World, entity: Entity, marker: ComponentCtor<Component>, widget: ComponentCtor<T>): T | undefined {
    const entityManager = world.entityManager;
    return entityManager.exists(entity) && entityManager.hasComponent(entity, marker) ? entityManager.getComponent<T>(entity, widget) : undefined;
}

export function focusedOrPressed(world: World, entities: readonly Entity[]): boolean {
    const focused = world.resources.tryGet(UiFocus)?.focused;
    return entities.some(entity => entity === focused || widgetOf(world, entity, UiState)?.pressed === true);
}


export function fieldBox(): UiBox {
    return Object.assign(new UiBox(), {background: FIELD_BACKGROUND, focusedBackground: FOCUSED_FIELD_BACKGROUND});
}

export function plainButton(): UiButton {
    return Object.assign(new UiButton(), {border: "none", paddingX: NO_PADDING});
}

export function fieldButton(): UiButton {
    return Object.assign(plainButton(), {background: FIELD_BACKGROUND, focusedBackground: FOCUSED_FIELD_BACKGROUND});
}
