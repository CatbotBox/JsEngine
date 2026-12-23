import type {Entity} from "@jsengine/engine/core";
import type {EditorFieldValue} from "../../editorProtocol";
import {RotationEulerCache} from "../../model/rotationEulerCache";
import {WorkspaceFileReadings} from "./fileReadings";
import type {InspectorFieldBinding} from "./inspectorFieldBinding";
import type {FoldoutStates} from "./inspectorServices";

interface FormBinding {
    readonly typeName: string;
    readonly key: string;
    readonly binding: InspectorFieldBinding;
}

export class FieldForm implements FoldoutStates {
    public readonly openPaths = new Map<string, boolean>();
    public readonly nestedFoldouts = new Map<Entity, string>();
    public readonly bindingsByWidget = new Map<Entity, InspectorFieldBinding>();
    public readonly rotations = new RotationEulerCache();
    public readonly files = new WorkspaceFileReadings();
    private bindings: FormBinding[] = [];

    public get editing(): boolean {
        return this.bindings.some(({binding}) => binding.drawer.editing() || binding.gestureOpen);
    }

    public bind(typeName: string, key: string, binding: InspectorFieldBinding): void {
        this.bindings.push({typeName, key, binding});
        for (const widget of binding.drawer.widgets) this.bindingsByWidget.set(widget, binding);
    }

    public bindingOf(typeName: string, key: string): InspectorFieldBinding | undefined {
        return this.bindings.find(entry => entry.typeName === typeName && entry.key === key)?.binding;
    }

    public valuesOf(typeName: string, key: string): readonly EditorFieldValue[] | undefined {
        return this.bindingOf(typeName, key)?.values;
    }

    public show(typeName: string, key: string, values: readonly EditorFieldValue[]): void {
        this.bindingOf(typeName, key)?.show(values);
    }

    public refresh(): void {
        for (const {binding} of this.bindings) binding.refresh();
    }

    public clear(): void {
        for (const {binding} of this.bindings) binding.dispose();
        this.bindings = [];
        this.bindingsByWidget.clear();
        this.nestedFoldouts.clear();
    }

    public dispose(): void {
        this.clear();
        this.files.dispose();
    }
}
