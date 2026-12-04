import {commandBufferOf, ENTITIES_INCLUDING_DISABLED} from "@jsengine/engine/core";
import type {Component, ComponentCtor, Entity, EntityQuery, World} from "@jsengine/engine/core";

export function showIf(world: World, entity: Entity, shown: boolean): void {
    if (world.entityManager.exists(entity) && world.entityManager.isEnabled(entity) === shown) return;
    commandBufferOf(world).setEnabledState(entity, shown);
}

export function entitiesIncludingDisabled<Spec extends ComponentCtor<Component>[]>(query: EntityQuery<Spec>): Entity[] {
    const entities: Entity[] = [];
    query.stream({}, ENTITIES_INCLUDING_DISABLED).consume(({entity}) => void entities.push(entity));
    return entities;
}
