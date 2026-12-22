import {commandBufferOf, NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import type {PrefabAsset} from "@jsengine/engine/scene";
import {NO_PARENT_INDEX, NOT_IN_TREE, UiFocus, UiTreeIndex} from "@jsengine/engine/ui";
import {SpawnedMenu} from "./menus";

const HIDDEN = false;
const SHOWN = true;

function treeRootOf(world: World, entity: Entity): Entity {
    const tree = world.resources.tryGet(UiTreeIndex);
    let node = tree?.indexOf(entity) ?? NOT_IN_TREE;
    if (tree === undefined || node === NOT_IN_TREE) return NULL_ENTITY;
    while (tree.parentIndex[node] !== NO_PARENT_INDEX) node = tree.parentIndex[node];
    return tree.entities[node];
}

export class CoveringPanel {
    public readonly menu = new SpawnedMenu();
    private _coveredPanel: Entity = NULL_ENTITY;
    private _returnFocus: Entity = NULL_ENTITY;

    public get isOpen(): boolean {
        return this.menu.isOpen;
    }

    public open(world: World, prefab: PrefabAsset, chosen: Entity): void {
        this._returnFocus = chosen;
        this._coveredPanel = treeRootOf(world, chosen);
        if (this._coveredPanel !== NULL_ENTITY) commandBufferOf(world).setEnabledState(this._coveredPanel, HIDDEN);
        this.menu.open(world, prefab);
    }

    public closeLeavingCoveredHidden(world: World): void {
        this._coveredPanel = NULL_ENTITY;
        this._returnFocus = NULL_ENTITY;
        this.close(world);
    }

    public close(world: World): void {
        const entityManager = world.entityManager;
        this.menu.close(world);
        if (entityManager.exists(this._coveredPanel)) commandBufferOf(world).setEnabledState(this._coveredPanel, SHOWN);
        if (entityManager.exists(this._returnFocus)) world.resources.getOrCreate(UiFocus).focus(this._returnFocus);
        this._coveredPanel = NULL_ENTITY;
        this._returnFocus = NULL_ENTITY;
    }
}
