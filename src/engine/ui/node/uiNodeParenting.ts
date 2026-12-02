import type {Entity, EntityCommandBuffer, World} from "../../core";
import {Children} from "../../translation/children";
import {Parent} from "../../translation/parent";

export function moveUiNode(world: World, buffer: EntityCommandBuffer, entity: Entity, parent: Entity): boolean {
    const entityManager = world.entityManager;
    if (!entityManager.exists(entity) || !entityManager.exists(parent)) return false;
    const link = entityManager.getComponent<Parent>(entity, Parent);
    if (link === undefined) {
        buffer.addComponent(entity, new Parent(parent));
        return true;
    }
    if (link.entity === parent) return true;
    if (entityManager.exists(link.entity)) entityManager.getComponent<Children>(link.entity, Children)?.removeChildKeepingOrder(entity);
    link.entity = parent;
    entityManager.getComponent<Children>(parent, Children)?.addChild(entity);
    return true;
}
