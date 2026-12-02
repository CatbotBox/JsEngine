import {NULL_ENTITY} from "../../core";
import type {Entity, World} from "../../core";
import {parentEntityOf} from "../../scene/sceneHierarchy";
import {UiPopup} from "./uiPopup";

export function isWithinEntity(world: World, entity: Entity, ancestor: Entity): boolean {
    if (entity === NULL_ENTITY || ancestor === NULL_ENTITY) return false;
    for (let node: Entity | undefined = entity; node !== undefined; node = parentEntityOf(world, node)) {
        if (node === ancestor) return true;
    }
    return false;
}

export function popupContaining(world: World, entity: Entity): Entity {
    const entityManager = world.entityManager;
    if (entity === NULL_ENTITY || !entityManager.exists(entity)) return NULL_ENTITY;
    for (let node: Entity | undefined = entity; node !== undefined; node = parentEntityOf(world, node)) {
        if (entityManager.hasComponent(node, UiPopup)) return node;
    }
    return NULL_ENTITY;
}
