import {System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {dragSessionOf, UiDropValidators, UiEvents, UiFoldout} from "@jsengine/engine/ui";
import type {UiEventOfType} from "@jsengine/engine/ui";
import {CLOSED_FOLDOUTS_STORAGE_KEY, closedFoldoutsText, parseClosedFoldouts} from "../../model/closedFoldouts";
import type {EditorStorage} from "../../model/editorStorage";
import type {EditorWorkspace} from "../../model/editorWorkspace";
import {EditorAppProject} from "./editorAppProject";
import {editorAppStorageOf} from "./editorAppStorage";
import {EditorAppInspector} from "./inspectorComponents";
import {widgetOf} from "./inspectorDrawer";
import {FieldBindingDrops} from "./inspectorDrops";
import {draggedPayloadOf} from "./projectDragPayload";
import {EditorAppInspectorPanel} from "./inspectorPanelState";

export class EditorAppInspectorEditSystem extends System {
    private readonly _lists = this.createEntityQuery([EditorAppInspector]);
    private _drops!: FieldBindingDrops;
    private _storage!: EditorStorage;
    private _restored = false;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [RenderingSystemGroup];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._lists);
        const resources = this.world.resources;
        this._drops = new FieldBindingDrops(this.world, widget => resources.getOrCreate(EditorAppInspectorPanel).bindingsByWidget.get(widget), () => resources.getOrCreate(EditorAppProject).workspace);
        resources.getOrCreate(UiDropValidators).add(this._drops);
        this._storage = editorAppStorageOf(this.world);
    }

    protected override onDestroy(): void {
        this.world.resources.tryGet(UiDropValidators)?.remove(this._drops);
    }

    onUpdate(): void {
        const resources = this.world.resources;
        const panel = resources.getOrCreate(EditorAppInspectorPanel);
        if (!this._restored) this.restoreClosedFoldouts(panel);
        const events = resources.tryGet(UiEvents);
        if (events === undefined) return;
        const workspace = resources.getOrCreate(EditorAppProject).workspace;
        for (const event of events.events) {
            if (event.type === "drop") this.dropped(panel, workspace, event);
            if (event.type !== "change" && event.type !== "submit" && event.type !== "click") continue;
            const binding = panel.bindingsByWidget.get(event.target);
            if (binding !== undefined) binding.edited(event.target, event.type).catch(error => this.report(workspace, error));
            else if (event.type === "change") this.foldoutToggled(panel, event.target);
        }
    }

    private restoreClosedFoldouts(panel: EditorAppInspectorPanel): void {
        this._restored = true;
        for (const typeName of parseClosedFoldouts(this._storage.read(CLOSED_FOLDOUTS_STORAGE_KEY))) panel.closedTypes.add(typeName);
    }

    private dropped(panel: EditorAppInspectorPanel, workspace: EditorWorkspace | undefined, drop: UiEventOfType<"drop">): void {
        const binding = panel.bindingsByWidget.get(drop.target);
        const drag = draggedPayloadOf(this.world, dragSessionOf(this.world), workspace);
        if (binding !== undefined && drag !== undefined) binding.dropped(drop.target, drag).catch(error => this.report(workspace, error));
    }

    private foldoutToggled(panel: EditorAppInspectorPanel, target: Entity): void {
        const foldout = widgetOf(this.world, target, UiFoldout);
        if (foldout === undefined) return;
        const typeName = panel.foldoutTypes.get(target);
        const path = panel.nestedFoldouts.get(target);
        if (path !== undefined) panel.openPaths.set(path, foldout.open);
        if (typeName === undefined) return;
        if (foldout.open) panel.closedTypes.delete(typeName);
        else panel.closedTypes.add(typeName);
        this._storage.write(CLOSED_FOLDOUTS_STORAGE_KEY, closedFoldoutsText(panel.closedTypes));
    }

    private report(workspace: EditorWorkspace | undefined, error: unknown): void {
        if (workspace === undefined) throw error;
        workspace.reportError(error);
    }
}
