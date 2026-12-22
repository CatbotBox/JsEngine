import type {Entity, EntityCommandBuffer, World} from "../../core";
import {setParent} from "../../translation/hierarchy";
import {Parent} from "../../translation/parent";

export function moveUiNode(world: World, buffer: EntityCommandBuffer, entity: Entity, parent: Entity): boolean {
    const entityManager = world.entityManager;
    if (!entityManager.exists(entity) || !entityManager.exists(parent)) return false;
    const link = entityManager.getComponent<Parent>(entity, Parent);
    if (link === undefined) setParent(buffer, entity, parent);
    else if (link.entity !== parent) setParent(entityManager, entity, parent);
    return true;
}
