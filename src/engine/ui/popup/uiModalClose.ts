import {EntityCommandBufferSystem, getEntityCreationOrder, NULL_ENTITY} from "../../core";
import type {Entity, EntityCommandBuffer, World} from "../../core";
import {parentEntityOf} from "../../scene/sceneHierarchy";
import {UiEvents} from "../input/uiEvents";
import {UiFocus} from "../input/uiFocus";
import {destroyUiHierarchy, returnUiFocus} from "./uiHierarchyClose";
import {UiModal} from "./uiModal";
import {NOT_STACKED, UiModalStack} from "./uiModalStack";
import {UiPendingModalCloses} from "./uiPendingModalCloses";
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

function emitModalCancel(world: World, modal: Entity): void {
    world.resources.getOrCreate(UiEvents).emit("cancel", modal, modal, NO_POSITION, NO_POSITION);
}

function closeUiModalOnceSpawned(world: World, entity: Entity, emitsCancel: boolean): void {
    if (getEntityCreationOrder(entity) === undefined) return;
    const pending = world.resources.getOrCreate(UiPendingModalCloses).modals;
    if (pending.includes(entity)) return;
    pending.push(entity);
    if (emitsCancel) emitModalCancel(world, entity);
}

function destroyClosedModal(world: World, buffer: EntityCommandBuffer, entity: Entity): void {
    const modal = world.entityManager.getComponent<UiModal>(entity, UiModal);
    if (modal === undefined || modal.closing) return;
    modal.closing = true;
    destroyUiHierarchy(world, buffer, entity);
}

export function destroyModalsClosedBeforeSpawn(world: World, pending: Entity[], buffer: EntityCommandBuffer): void {
    const entityManager = world.entityManager;
    for (let i = pending.length - 1; i >= 0; i--) {
        const entity = pending[i];
        const spawned = entityManager.exists(entity);
        if (!spawned && getEntityCreationOrder(entity) !== undefined) continue;
        pending[i] = pending[pending.length - 1];
        pending.length--;
        if (spawned) destroyClosedModal(world, buffer, entity);
    }
    if (!buffer.isEmpty) buffer.playback(entityManager);
}

export function closeUiModal(world: World, entity: Entity, emitsCancel: boolean): void {
    const entityManager = world.entityManager;
    if (!entityManager.exists(entity)) {
        closeUiModalOnceSpawned(world, entity, emitsCancel);
        return;
    }
    const modal = entityManager.getComponent<UiModal>(entity, UiModal);
    if (modal === undefined || modal.closing) return;
    modal.closing = true;
    forgetUiModal(world, entity);
    if (emitsCancel) emitModalCancel(world, entity);
    destroyUiHierarchy(world, world.getOrCreateSystem(EntityCommandBufferSystem).getEntityCommandBuffer(), entity);
}
