import {EntityCommandBufferSystem, NULL_ENTITY} from "../core";
import type {Entity, World} from "../core";
import {parentEntityOf} from "../scene/sceneHierarchy";
import {UiEvents} from "./uiEvents";
import {UiFocus} from "./uiFocus";
import {destroyUiHierarchy, returnUiFocus} from "./uiHierarchyClose";
import {UiModal} from "./uiModal";
import {NOT_STACKED, UiModalStack} from "./uiModalStack";
import {isWithinEntity} from "./uiPopupScope";

const NO_POSITION = 0;

export function modalContaining(world: World, entity: Entity): Entity {
    const entityManager = world.entityManager;
    if (entity === NULL_ENTITY || !entityManager.exists(entity)) return NULL_ENTITY;
    for (let node: Entity | undefined = entity; node !== undefined; node = parentEntityOf(world, node)) {
        if (entityManager.hasComponent(node, UiModal)) return node;
    }
    return NULL_ENTITY;
}

export function forgetUiModal(world: World, modal: Entity): void {
    const resources = world.resources;
    const stack = resources.getOrCreate(UiModalStack);
    const index = stack.indexOf(modal);
    if (index === NOT_STACKED) return;
    const focus = resources.getOrCreate(UiFocus);
    const returnFocus = stack.returnFocusAt(index);
    const restoresFocus = index === stack.count - 1 || isWithinEntity(world, focus.focused, modal);
    stack.removeAt(index);
    for (let above = index; above < stack.count; above++) {
        if (isWithinEntity(world, stack.returnFocusAt(above), modal)) stack.setReturnFocusAt(above, returnFocus);
    }
    focus.trapWithin(stack.topmost);
    if (restoresFocus) returnUiFocus(world, focus, returnFocus);
}

export function closeUiModal(world: World, entity: Entity, emitsCancel: boolean): void {
    const entityManager = world.entityManager;
    if (!entityManager.exists(entity)) return;
    const modal = entityManager.getComponent<UiModal>(entity, UiModal);
    if (modal === undefined || modal.closing) return;
    modal.closing = true;
    forgetUiModal(world, entity);
    if (emitsCancel) world.resources.getOrCreate(UiEvents).emit("cancel", entity, entity, NO_POSITION, NO_POSITION);
    destroyUiHierarchy(world, world.getOrCreateSystem(EntityCommandBufferSystem).getEntityCommandBuffer(), entity);
}
