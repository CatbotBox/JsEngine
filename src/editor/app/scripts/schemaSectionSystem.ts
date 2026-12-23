import type {Entity, System, SystemCtor} from "@jsengine/engine/core";
import {PointerButton} from "@jsengine/engine/input";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {menuItem, openUiContextMenu, UiEvents, UiRect} from "@jsengine/engine/ui";
import type {EditorWorkspace} from "../../model/editorWorkspace";
import type {SchemaAction, SchemaLine} from "../../model/schemaSections";
import {EditorAppDataAssetsDetails} from "./dataAssetsComponents";
import {EditorAppDataAssetsSystem} from "./dataAssetsPanel";
import {EditorAppDataAssetsPanel} from "./dataAssetsPanelState";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppSystem} from "./editorAppSystem";
import {widgetOf} from "./inspectorDrawer";

const MENU_ROWS_BELOW = 1;
const OPEN = true;

export class EditorAppSchemaSectionSystem extends EditorAppSystem {
    private readonly _details = this.createEntityQuery([EditorAppDataAssetsDetails]);

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup, EditorAppDataAssetsSystem];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._details);
    }

    onUpdate(): void {
        const resources = this.world.resources;
        const events = resources.tryGet(UiEvents);
        const workspace = resources.getOrCreate(EditorAppProject).workspace;
        if (events === undefined || workspace === undefined) return;
        const state = resources.getOrCreate(EditorAppDataAssetsPanel);
        for (const choice of events.of("choose")) {
            const line = state.schemaMenuButtons.get(choice.target) ?? state.schemaRows.get(choice.target);
            const action = line?.actions.find(each => each.label === choice.id);
            if (action !== undefined) this.run(action, workspace);
        }
        if (events.of("contextMenu").length > 0) this.openRowMenu(events, state);
        for (const click of events.of("click")) {
            if (click.button !== PointerButton.Left) continue;
            const pressed = state.schemaButtons.get(click.target), line = state.schemaMenuButtons.get(click.target);
            if (pressed?.foldoutPath !== undefined) state.form.openPaths.set(pressed.foldoutPath, OPEN);
            if (pressed !== undefined) this.run(pressed.action, workspace);
            const rect = line === undefined ? undefined : widgetOf(this.world, click.target, UiRect);
            if (line !== undefined && rect !== undefined) this.openMenu(click.target, line, rect.x, rect.y + MENU_ROWS_BELOW);
        }
    }

    private openRowMenu(events: UiEvents, state: EditorAppDataAssetsPanel): void {
        for (const [row, line] of state.schemaRows) {
            const request = events.within(row).find(event => event.type === "contextMenu");
            if (request !== undefined) this.openMenu(row, line, request.x, request.y);
        }
    }

    private openMenu(owner: Entity, line: SchemaLine, x: number, y: number): void {
        openUiContextMenu(this.world, owner, line.actions.map(action => menuItem(action.label, action.label)), x, y);
    }

    private run(action: SchemaAction, workspace: EditorWorkspace): void {
        action.run().catch(error => workspace.reportError(error));
    }
}
