import {Resource, System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {dragSessionOf, UiDropValidators, UiEvents, UiFoldout} from "@jsengine/engine/ui";
import type {EditorWorkspace} from "../../model/editorWorkspace";
import {EditorAppProject} from "./editorAppProject";
import type {FieldForm} from "./fieldForm";
import {FieldBindingDrops} from "./inspectorDrops";
import {widgetOf} from "./inspectorDrawer";
import type {InspectorFieldBinding} from "./inspectorFieldBinding";
import {draggedPayloadOf} from "./projectDragPayload";

export class EditorAppFieldForms extends Resource {
    public readonly forms = new Set<FieldForm>();

    public bindingOf(widget: Entity): InspectorFieldBinding | undefined {
        for (const form of this.forms) {
            const binding = form.bindingsByWidget.get(widget);
            if (binding !== undefined) return binding;
        }
        return undefined;
    }
}

export class EditorAppFieldFormSystem extends System {
    private _drops!: FieldBindingDrops;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [RenderingSystemGroup];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(EditorAppFieldForms);
        const resources = this.world.resources;
        this._drops = new FieldBindingDrops(this.world, widget => resources.tryGet(EditorAppFieldForms)?.bindingOf(widget), () => resources.getOrCreate(EditorAppProject).workspace);
        resources.getOrCreate(UiDropValidators).add(this._drops);
    }

    protected override onDestroy(): void {
        this.world.resources.tryGet(UiDropValidators)?.remove(this._drops);
    }

    onUpdate(): void {
        const resources = this.world.resources;
        const forms = resources.getOrCreate(EditorAppFieldForms);
        const workspace = resources.getOrCreate(EditorAppProject).workspace;
        for (const event of resources.tryGet(UiEvents)?.events ?? []) {
            if (event.type === "drop") {
                const drag = draggedPayloadOf(this.world, dragSessionOf(this.world), workspace);
                const binding = forms.bindingOf(event.target);
                if (binding !== undefined && drag !== undefined) binding.dropped(event.target, drag).catch(error => this.report(workspace, error));
            }
            if (event.type !== "change" && event.type !== "submit" && event.type !== "click") continue;
            const binding = forms.bindingOf(event.target);
            if (binding !== undefined) binding.edited(event.target, event.type).catch(error => this.report(workspace, error));
            else if (event.type === "change") this.foldoutToggled(forms, event.target);
        }
        for (const form of forms.forms) form.refresh();
    }

    private foldoutToggled(forms: EditorAppFieldForms, target: Entity): void {
        const foldout = widgetOf(this.world, target, UiFoldout);
        if (foldout === undefined) return;
        for (const form of forms.forms) {
            const path = form.nestedFoldouts.get(target);
            if (path !== undefined) form.openPaths.set(path, foldout.open);
        }
    }

    private report(workspace: EditorWorkspace | undefined, error: unknown): void {
        if (workspace === undefined) throw error;
        workspace.reportError(error);
    }
}
