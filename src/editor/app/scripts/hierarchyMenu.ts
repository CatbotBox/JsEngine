import {System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {listContextRowOf, openUiContextMenu, selectListRow, treeRowAt, UiEvents, UiListContextRow} from "@jsengine/engine/ui";
import type {UiContextMenuEvent, UiTreeKey} from "@jsengine/engine/ui";
import type {MenuEntry} from "../../model/commandMenuEntries";
import type {EditorWorkspace} from "../../model/editorWorkspace";
import {hierarchyMenu, sceneMenu} from "../../model/hierarchyMenus";
import {CommandUiMenu} from "./commandMenuItems";
import {EditorAppHierarchy} from "./components";
import type {EditorAppCommands} from "./editorAppCommands";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppHierarchyMoveSystem} from "./hierarchyMoves";
import {EditorAppHierarchyPanel} from "./hierarchyPanelState";
import {EditorAppHierarchyRenameSystem} from "./hierarchyRenames";
import {isEntityKey} from "./hierarchyTree";

const NOTHING_CLICKED = undefined;
const NOTHING_SELECTED: readonly Entity[] = [];

export class EditorAppHierarchyMenuSystem extends System {
    private readonly _views = this.createEntityQuery([EditorAppHierarchy]);
    private readonly _contextRow = new UiListContextRow();

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup, EditorAppHierarchyMoveSystem, EditorAppHierarchyRenameSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [RenderingSystemGroup];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._views);
    }

    onUpdate(): void {
        const resources = this.world.resources;
        const events = resources.tryGet(UiEvents);
        const project = resources.getOrCreate(EditorAppProject);
        const workspace = project.workspace;
        if (events === undefined) return;
        const panel = resources.getOrCreate(EditorAppHierarchyPanel);
        for (const choice of events.of("choose")) {
            if (panel.tree.sourcesTreeOf(choice.target)) panel.menu?.run(choice.id);
        }
        for (const request of events.of("contextMenu")) {
            if (panel.tree.sourcesTreeOf(request.target)) this.open(request, project.commands, workspace, panel);
        }
    }

    private open(request: UiContextMenuEvent, commands: EditorAppCommands, workspace: EditorWorkspace | undefined, panel: EditorAppHierarchyPanel): void {
        const view = request.target;
        const found = listContextRowOf(this.world, request, this._contextRow);
        const key = treeRowAt(this.world, view, found.index)?.key;
        const menu = panel.menu = new CommandUiMenu(this.entriesFor(view, key, found.index, commands, workspace, panel));
        openUiContextMenu(this.world, view, menu.items, found.x, found.y);
    }

    private entriesFor(view: Entity, key: UiTreeKey | undefined, index: number, commands: EditorAppCommands, workspace: EditorWorkspace | undefined, panel: EditorAppHierarchyPanel): MenuEntry[] {
        if (key === undefined || workspace === undefined) return hierarchyMenu(commands, NOTHING_CLICKED, NOTHING_SELECTED);
        if (!isEntityKey(key)) {
            const entry = panel.tree.groupOf(key)?.entry;
            return entry === undefined ? hierarchyMenu(commands, NOTHING_CLICKED, NOTHING_SELECTED) : sceneMenu(commands, entry);
        }
        if (!workspace.selection.includes(key)) {
            selectListRow(this.world, view, index);
            workspace.select([key]);
            panel.shownSelection = workspace.selection;
        }
        return hierarchyMenu(commands, key, workspace.selection);
    }
}
