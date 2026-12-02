import type {Entity, World} from "@jsengine/engine/core";
import {NO_ROW_INDEX, treeRowAt, UiTreeViewState} from "@jsengine/engine/ui";
import type {UiDragDrop, UiDropValidator, UiDropZone, UiTreeKey} from "@jsengine/engine/ui";
import type {EditorWorkspace} from "../../model/editorWorkspace";
import {acceptsHierarchyDrag, EMPTY_AREA_DROP, entityRowDrop, sceneGroupDrop} from "../../model/hierarchyDrops";
import type {HierarchyDrop} from "../../model/hierarchyDrops";
import type {EditorAppHierarchyTree} from "./hierarchyTree";
import {isEntityKey} from "./hierarchyTree";

export const HIERARCHY_DRAG_KIND = "editorEntities";

const ACCEPTED = true;

export function hierarchyDropAt(world: World, view: Entity, tree: EditorAppHierarchyTree, workspace: EditorWorkspace, index: number, zone: UiDropZone): HierarchyDrop | undefined {
    if (index === NO_ROW_INDEX) return EMPTY_AREA_DROP;
    const row = treeRowAt(world, view, index);
    if (row === undefined) return undefined;
    if (!isEntityKey(row.key)) {
        const group = tree.groupOf(row.key);
        return group === undefined ? undefined : sceneGroupDrop(group);
    }
    const summary = tree.summaryOf(row.key);
    return summary === undefined ? undefined : entityRowDrop({summary, expanded: row.expanded}, zone, workspace.links());
}

export function draggedEntitiesOf(keys: readonly UiTreeKey[]): readonly Entity[] | undefined {
    return keys.every(isEntityKey) ? keys : undefined;
}

export class EditorAppHierarchyDrops implements UiDropValidator {
    public constructor(private readonly _world: World, private readonly _tree: EditorAppHierarchyTree, private readonly _workspaceOrNone: () => EditorWorkspace | undefined) {
    }

    public acceptsDrop(target: Entity, index: number, zone: UiDropZone, session: Readonly<UiDragDrop>): boolean {
        if (!this._tree.sourcesTreeOf(target)) return ACCEPTED;
        const workspace = this._workspaceOrNone();
        const state = this._world.entityManager.getComponent<UiTreeViewState>(target, UiTreeViewState);
        if (workspace === undefined || state === undefined || session.source !== target || session.kind !== HIERARCHY_DRAG_KIND) return false;
        const entities = draggedEntitiesOf(state.draggedKeys);
        const drop = hierarchyDropAt(this._world, target, this._tree, workspace, index, zone);
        return entities !== undefined && drop !== undefined && acceptsHierarchyDrag(workspace, {kind: "entities", entities}, drop);
    }
}
