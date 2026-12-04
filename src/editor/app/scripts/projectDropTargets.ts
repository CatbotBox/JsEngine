import type {Entity, World} from "@jsengine/engine/core";
import {NO_ROW_INDEX, treeRowAt} from "@jsengine/engine/ui";
import type {UiDragDrop, UiDropValidator} from "@jsengine/engine/ui";
import {acceptsFolderDrop, assetDragPayload} from "../../model/projectDrops";
import type {ProjectPanel} from "../../model/projectPanel";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppProjectFolders, EditorAppProjectItems} from "./projectComponents";
import {draggedPayloadOf} from "./projectDragPayload";

const ACCEPTED = true;

function isProjectItems(world: World, entity: Entity): boolean {
    return world.entityManager.exists(entity) && world.entityManager.hasComponent(entity, EditorAppProjectItems);
}

export function isProjectDropTarget(world: World, target: Entity): boolean {
    const entityManager = world.entityManager;
    return entityManager.exists(target) && (entityManager.hasComponent(target, EditorAppProjectItems) || entityManager.hasComponent(target, EditorAppProjectFolders));
}

export function projectFolderAt(world: World, target: Entity, index: number, panel: ProjectPanel): string | undefined {
    const entityManager = world.entityManager;
    if (entityManager.hasComponent(target, EditorAppProjectFolders)) {
        const key = treeRowAt(world, target, index)?.key;
        return typeof key === "string" ? key : undefined;
    }
    if (index === NO_ROW_INDEX) return panel.currentFolder;
    const item = panel.shownItems()[index];
    return item?.kind === "folder" ? item.path : undefined;
}

export class EditorAppProjectDrops implements UiDropValidator {
    public constructor(private readonly _world: World) {
    }

    public dragStarted(session: Readonly<UiDragDrop>): void {
        const project = this._world.resources.getOrCreate(EditorAppProject);
        const panel = project.projectPanel, workspace = project.workspace;
        if (panel === undefined || workspace === undefined || !isProjectItems(this._world, session.source)) return;
        const item = panel.shownItems()[session.sourceIndex];
        workspace.drag = item === undefined || item.kind === "folder" ? undefined : assetDragPayload(panel.selectedPaths, item.path, item.kind);
    }

    public acceptsDrop(target: Entity, index: number, _zone: unknown, session: Readonly<UiDragDrop>): boolean {
        if (!isProjectDropTarget(this._world, target)) return ACCEPTED;
        const project = this._world.resources.getOrCreate(EditorAppProject);
        const panel = project.projectPanel;
        const drag = draggedPayloadOf(this._world, session, project.workspace);
        const folder = panel === undefined ? undefined : projectFolderAt(this._world, target, index, panel);
        return drag !== undefined && folder !== undefined && acceptsFolderDrop(drag, folder);
    }
}
