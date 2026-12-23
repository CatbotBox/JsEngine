import type {Component, Entity, World} from "../../engine/core";
import type {SceneJsonValue} from "../../engine/scene/sceneDocument";
import type {UiStepEvent} from "../../engine/ui/input/uiEvents";

export const EDITOR_EXTENSIONS_EXPORT = "registerEditorExtensions";
export const SHARED_EDITOR_MODULES_KEY = "jsengineSharedEditorModules";

export const SHARED_EDITOR_MODULE_NAMES = [
    "@jsengine/engine/core",
    "@jsengine/engine/input",
    "@jsengine/engine/rendering",
    "@jsengine/engine/ui",
    "@jsengine/engine/ui/audio",
    "@jsengine/engine/ui/curve",
    "@jsengine/engine/ui/textArea",
] as const;

export type SharedEditorModules = Readonly<Record<typeof SHARED_EDITOR_MODULE_NAMES[number], object>>;

export interface ExtensionFieldDescription {
    readonly key: string;
    readonly kind: string;
    readonly typeName: string;
}

export type FieldStep = Pick<UiStepEvent, "index" | "steps" | "begins">;

export type FieldDrawerEvent = "change" | "submit" | "click" | FieldStep;

export type FieldDrawerEdit = {readonly values: readonly SceneJsonValue[]} | {readonly problem: string};

export interface FieldDrawerContext {
    readonly world: World;
    readonly componentName: string;
    readonly field: ExtensionFieldDescription;

    spawn(name: string, components: readonly Component[]): Entity;

    spawnUnder(parent: Entity, name: string, components: readonly Component[]): Entity;
}

export interface FieldDrawer {
    readonly controls: readonly Entity[];
    readonly dragIsOneUndoStep?: boolean;

    show(values: readonly unknown[]): void;

    edited(control: Entity, event: FieldDrawerEvent, values: readonly unknown[]): FieldDrawerEdit | undefined;

    editing?(): boolean;

    update?(): void;
}

export type FieldDrawerFactory = (context: FieldDrawerContext, values: readonly unknown[]) => FieldDrawer;

export interface EditorExtensions {
    registerFieldDrawer(typeName: string, factory: FieldDrawerFactory): void;
}

export interface EditorExtensionsModule {
    registerEditorExtensions(editor: EditorExtensions): void | Promise<void>;
}
