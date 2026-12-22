import {NULL_ENTITY} from "../../core";
import type {Entity, EntityCommandBuffer, World} from "../../core";
import {destroyWithDescendants} from "../../translation/hierarchy";
import type {UiFocus} from "../input/uiFocus";
import {focusSettingsOf} from "../input/uiFocusability";
import {acceptsUiInput} from "../input/uiInputTarget";

export const EMITS_CANCEL = true;
export const WITHOUT_CANCEL = false;

export function destroyUiHierarchy(world: World, buffer: EntityCommandBuffer, entity: Entity): void {
    destroyWithDescendants(world, buffer, entity);
}

export function canTakeUiFocus(world: World, entity: Entity): boolean {
    const entityManager = world.entityManager;
    return entity !== NULL_ENTITY && acceptsUiInput(entityManager, entity) && focusSettingsOf(entityManager, entity) !== undefined;
}

export function returnUiFocus(world: World, focus: UiFocus, entity: Entity): void {
    if (canTakeUiFocus(world, entity)) focus.focus(entity, focus.focusVisible);
    else focus.blur();
}
