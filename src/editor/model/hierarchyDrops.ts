import type {Entity} from "../../engine/core";
import {dropTargetFor, isDropAllowed, parentLookupOf, siblingListsOf, UNPARENT_TARGET} from "../../engine/ui/tree/hierarchyDrop";
import type {DropTarget, HierarchyLink, UiDropZone} from "../../engine/ui/tree/hierarchyDrop";
import type {EditorEntitySummary} from "../editorProtocol";
import type {DragPayload} from "./editorWorkspace";
import {isAssetKind} from "./projectFiles";
import type {SceneGroup} from "./sceneHierarchy";

export interface HierarchyDrop {
    readonly target: DropTarget<Entity>;
    readonly sceneId: number | undefined;
}

export interface HierarchyDropRow {
    readonly summary: EditorEntitySummary;
    readonly expanded: boolean;
}

export interface HierarchyDropWorkspace {
    readonly scenes: {readonly worldScenes: {readonly activeSceneId: number}};

    summaryOf(entity: Entity): EditorEntitySummary | undefined;

    links(): HierarchyLink<Entity>[];
}

export const EMPTY_AREA_DROP: HierarchyDrop = {target: UNPARENT_TARGET, sceneId: undefined};

export function sceneGroupDrop(group: SceneGroup): HierarchyDrop | undefined {
    if (!group.loaded || group.sceneId === null) return undefined;
    return {target: UNPARENT_TARGET, sceneId: group.sceneId};
}

export function entityRowDrop(row: HierarchyDropRow, zone: UiDropZone, links: readonly HierarchyLink<Entity>[]): HierarchyDrop {
    const summary = row.summary;
    const target = dropTargetFor({entity: summary.entity, parent: summary.parent, expandedWithChildren: row.expanded}, zone, siblingListsOf(links));
    return {target, sceneId: summary.sceneId};
}

function staysInScene(workspace: HierarchyDropWorkspace, entities: readonly Entity[], sceneId: number | undefined): boolean {
    if (sceneId === undefined) return true;
    return entities.every(entity => workspace.summaryOf(entity)?.sceneId === sceneId);
}

export function acceptsHierarchyDrag(workspace: HierarchyDropWorkspace, drag: DragPayload, drop: HierarchyDrop): boolean {
    if (drag.kind === "asset") {
        const landsInActiveScene = drop.target.parent !== null || drop.sceneId === undefined || drop.sceneId === workspace.scenes.worldScenes.activeSceneId;
        return isAssetKind(drag.fileKind) && landsInActiveScene;
    }
    return staysInScene(workspace, drag.entities, drop.sceneId) && isDropAllowed(drop.target, new Set(drag.entities), parentLookupOf(workspace.links()));
}
