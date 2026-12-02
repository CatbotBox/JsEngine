import {System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {draggedTreeKeys, dragSessionOf, movedTreeKeys, UiEvents} from "@jsengine/engine/ui";
import type {UiDropZone, UiTreeKey} from "@jsengine/engine/ui";
import type {EditorWorkspace} from "../../model/editorWorkspace";
import {acceptsHierarchyDrag} from "../../model/hierarchyDrops";
import {EditorAppHierarchy} from "./components";
import {EditorAppProject} from "./editorAppProject";
import {assetDropAt, draggedEntitiesOf, HIERARCHY_DRAG_KIND, hierarchyDropAt} from "./hierarchyDropTargets";
import {PROJECT_ASSET_DRAG_KIND} from "./projectAssetDragKind";
import {EditorAppHierarchyPanel} from "./hierarchyPanelState";
import {EditorAppHierarchySelectionSystem} from "./hierarchySelection";
import type {EditorAppHierarchyTree} from "./hierarchyTree";

export class EditorAppHierarchyMoveSystem extends System {
    private readonly _views = this.createEntityQuery([EditorAppHierarchy]);

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup, EditorAppHierarchySelectionSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [RenderingSystemGroup];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._views);
    }

    onUpdate(): void {
        const resources = this.world.resources;
        const workspace = resources.getOrCreate(EditorAppProject).workspace;
        const events = resources.tryGet(UiEvents);
        if (workspace === undefined || events === undefined) return;
        const tree = resources.getOrCreate(EditorAppHierarchyPanel).tree;
        const world = this.world;
        for (const drop of events.of("drop")) {
            if (!tree.sourcesTreeOf(drop.target)) continue;
            const kind = dragSessionOf(world).kind;
            if (kind === HIERARCHY_DRAG_KIND) this.move(tree, workspace, drop.target, draggedTreeKeys(world, drop.target), drop.index, drop.zone);
            else if (kind === PROJECT_ASSET_DRAG_KIND) this.instantiate(tree, workspace, drop.target, drop.index, drop.zone);
        }
        for (const move of events.of("move")) {
            if (tree.sourcesTreeOf(move.target)) this.move(tree, workspace, move.target, movedTreeKeys(world, move.target), move.index, move.zone);
        }
    }

    private instantiate(tree: EditorAppHierarchyTree, workspace: EditorWorkspace, view: Entity, index: number, zone: UiDropZone): void {
        const asset = assetDropAt(this.world, view, tree, workspace, index, zone);
        if (asset !== undefined) void workspace.instantiateAsset(asset.path, {target: asset.drop.target});
    }

    private move(tree: EditorAppHierarchyTree, workspace: EditorWorkspace, view: Entity, keys: readonly UiTreeKey[], index: number, zone: UiDropZone): void {
        const entities = draggedEntitiesOf(keys);
        const drop = hierarchyDropAt(this.world, view, tree, workspace, index, zone);
        if (entities === undefined || drop === undefined || !acceptsHierarchyDrag(workspace, {kind: "entities", entities}, drop)) return;
        void workspace.reparent(entities, drop.target);
    }
}
