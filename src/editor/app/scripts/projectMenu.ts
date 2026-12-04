import {System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {listContextRowOf, openUiContextMenu, PLAIN_CLICK, treeRowAt, UiEvents, UiListContextRow} from "@jsengine/engine/ui";
import type {UiContextMenuEvent} from "@jsengine/engine/ui";
import type {MenuEntry} from "../../model/commandMenuEntries";
import {ROOT_FOLDER_PATH} from "../../model/projectFiles";
import {projectFolderMenu, projectItemMenu} from "../../model/projectMenus";
import type {ProjectPanel} from "../../model/projectPanel";
import {CommandUiMenu} from "./commandMenuItems";
import type {EditorAppCommands} from "./editorAppCommands";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppProjectFolders, EditorAppProjectItems} from "./projectComponents";
import {isProjectDropTarget} from "./projectDropTargets";
import {EditorAppProjectPanel} from "./projectPanelResource";

function folderMenu(commands: EditorAppCommands, panel: ProjectPanel, folder: string): MenuEntry[] {
    return projectFolderMenu(commands, folder, folder === ROOT_FOLDER_PATH, panel.selectedPaths);
}

export class EditorAppProjectMenuSystem extends System {
    private readonly _views = this.createEntityQuery([EditorAppProjectItems]);
    private readonly _contextRow = new UiListContextRow();

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup];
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
        const panel = project.projectPanel;
        if (events === undefined || panel === undefined) return;
        const shown = resources.getOrCreate(EditorAppProjectPanel);
        for (const choice of events.of("choose")) {
            if (isProjectDropTarget(this.world, choice.target)) shown.menu?.run(choice.id);
        }
        for (const request of events.of("contextMenu")) {
            if (!isProjectDropTarget(this.world, request.target)) continue;
            const found = listContextRowOf(this.world, request, this._contextRow);
            const menu = shown.menu = new CommandUiMenu(this.entriesFor(request, found.index, project.commands, panel));
            openUiContextMenu(this.world, request.target, menu.items, found.x, found.y);
        }
    }

    private entriesFor(request: UiContextMenuEvent, index: number, commands: EditorAppCommands, panel: ProjectPanel): MenuEntry[] {
        const view: Entity = request.target;
        if (this.entityManager.hasComponent(view, EditorAppProjectFolders)) {
            const key = treeRowAt(this.world, view, index)?.key;
            return folderMenu(commands, panel, typeof key === "string" ? key : panel.currentFolder);
        }
        const item = panel.shownItems()[index];
        if (item === undefined) return folderMenu(commands, panel, panel.currentFolder);
        if (!panel.selectedPaths.includes(item.path)) panel.clickItem(item.path, PLAIN_CLICK);
        if (item.kind === "folder") return folderMenu(commands, panel, item.path);
        return projectItemMenu(commands, {path: item.path, kind: item.kind}, panel.selectedPaths);
    }
}
