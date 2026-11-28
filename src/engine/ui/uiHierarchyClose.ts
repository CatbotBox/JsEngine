import {NULL_ENTITY} from "../core";
import type {Entity, EntityCommandBuffer, World} from "../core";
import {childEntitiesOf} from "../scene/sceneHierarchy";
import type {UiFocus} from "./uiFocus";
import {focusSettingsOf} from "./uiFocusability";
import {acceptsUiInput} from "./uiInputTarget";

export const EMITS_CANCEL = true;
export const WITHOUT_CANCEL = false;

export function destroyUiHierarchy(world: World, buffer: EntityCommandBuffer, entity: Entity): void {
    const children = childEntitiesOf(world, entity);
    for (let i = 0; i < children.length; i++) destroyUiHierarchy(world, buffer, children[i]);
    buffer.destroyEntity(entity);
}

export function canTakeUiFocus(world: World, entity: Entity): boolean {
    const entityManager = world.entityManager;
    return entity !== NULL_ENTITY && acceptsUiInput(entityManager, entity) && focusSettingsOf(entityManager, entity) !== undefined;
}

export function returnUiFocus(world: World, focus: UiFocus, entity: Entity): void {
    if (canTakeUiFocus(world, entity)) focus.focus(entity, focus.focusVisible);
    else focus.blur();
}
