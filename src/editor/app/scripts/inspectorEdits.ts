import {System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {UiEvents, UiFoldout} from "@jsengine/engine/ui";
import type {EditorWorkspace} from "../../model/editorWorkspace";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppInspector} from "./inspectorComponents";
import {widgetOf} from "./inspectorDrawer";
import {EditorAppInspectorPanel} from "./inspectorPanelState";

export class EditorAppInspectorEditSystem extends System {
    private readonly _lists = this.createEntityQuery([EditorAppInspector]);

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [RenderingSystemGroup];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._lists);
    }

    onUpdate(): void {
        const resources = this.world.resources;
        const events = resources.tryGet(UiEvents);
        if (events === undefined) return;
        const panel = resources.getOrCreate(EditorAppInspectorPanel);
        const workspace = resources.getOrCreate(EditorAppProject).workspace;
        for (const event of events.events) {
            if (event.type !== "change" && event.type !== "submit") continue;
            const binding = panel.bindingsByWidget.get(event.target);
            if (binding !== undefined) binding.edited(event.target, event.type).catch(error => this.report(workspace, error));
            else if (event.type === "change") this.foldoutToggled(panel, event.target);
        }
    }

    private foldoutToggled(panel: EditorAppInspectorPanel, target: Entity): void {
        const typeName = panel.foldoutTypes.get(target);
        const foldout = typeName === undefined ? undefined : widgetOf(this.world, target, UiFoldout);
        if (typeName === undefined || foldout === undefined) return;
        if (foldout.open) panel.closedTypes.delete(typeName);
        else panel.closedTypes.add(typeName);
    }

    private report(workspace: EditorWorkspace | undefined, error: unknown): void {
        if (workspace === undefined) throw error;
        workspace.reportError(error);
    }
}
