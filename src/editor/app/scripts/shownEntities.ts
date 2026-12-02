import {commandBufferOf} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";

export function showIf(world: World, entity: Entity, shown: boolean): void {
    if (world.entityManager.exists(entity) && world.entityManager.isEnabled(entity) === shown) return;
    commandBufferOf(world).setEnabledState(entity, shown);
}
