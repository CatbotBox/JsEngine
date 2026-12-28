import {NULL_ENTITY, Resource} from "../../core";
import type {Entity, World} from "../../core";
import type {PrefabAsset} from "../../scene/prefabAsset";

export class NameMenuState extends Resource {
    public wantedPrefab: PrefabAsset | undefined = undefined;
    public root: Entity = NULL_ENTITY;
}

export function openNameMenu(world: World, prefab: PrefabAsset): void {
    world.resources.getOrCreate(NameMenuState).wantedPrefab = prefab;
}

export function isNameMenuOpen(world: World): boolean {
    const state = world.resources.tryGet(NameMenuState);
    return state !== undefined && (state.wantedPrefab !== undefined || world.entityManager.exists(state.root));
}
