import {commandBufferOf} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import {UiText} from "@jsengine/engine/ui";

export function showUiText(world: World, entity: Entity, text: string): void {
    const label = world.entityManager.getComponent<UiText>(entity, UiText);
    if (label !== undefined && label.text !== text) label.text = text;
}

export function setUiShown(world: World, entity: Entity, shown: boolean): void {
    const entityManager = world.entityManager;
    if (entityManager.exists(entity) && entityManager.isEnabled(entity) !== shown) commandBufferOf(world).setEnabledState(entity, shown);
}
