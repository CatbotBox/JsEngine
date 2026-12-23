import {NULL_ENTITY, Resource} from "../../core";
import type {Entity, World} from "../../core";

export class CoopMenuState extends Resource {
    public wanted = false;
    public root: Entity = NULL_ENTITY;
}

export function openCoopMenu(world: World): void {
    world.resources.getOrCreate(CoopMenuState).wanted = true;
}

export function isCoopMenuOpen(world: World): boolean {
    const state = world.resources.tryGet(CoopMenuState);
    return state !== undefined && world.entityManager.exists(state.root);
}
