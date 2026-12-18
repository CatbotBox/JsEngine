import {NULL_ENTITY} from "@jsengine/engine/core";
import type {Component, ComponentCtor, Entity, World} from "@jsengine/engine/core";
import {parentEntityOf} from "@jsengine/engine/scene";

export function isWithinEntity(world: World, entity: Entity, ancestor: Entity): boolean {
    if (ancestor === NULL_ENTITY || !world.entityManager.exists(entity)) return false;
    for (let node: Entity | undefined = entity; node !== undefined; node = parentEntityOf(world, node)) {
        if (node === ancestor) return true;
    }
    return false;
}

export function isWithinMarked(world: World, entity: Entity, marker: ComponentCtor<Component>): boolean {
    if (!world.entityManager.exists(entity)) return false;
    for (let node: Entity | undefined = entity; node !== undefined; node = parentEntityOf(world, node)) {
        if (world.entityManager.hasComponent(node, marker)) return true;
    }
    return false;
}
