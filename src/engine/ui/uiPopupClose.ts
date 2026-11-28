import {EntityCommandBufferSystem, NULL_ENTITY} from "../core";
import type {Entity, EntityCommandBuffer, World} from "../core";
import {childEntitiesOf} from "../scene/sceneHierarchy";
import {UiEvents} from "./uiEvents";
import {UiFocus} from "./uiFocus";
import {focusSettingsOf} from "./uiFocusability";
import {acceptsUiInput} from "./uiInputTarget";
import {UiPopup} from "./uiPopup";
import {isWithinEntity} from "./uiPopupScope";

export const EMITS_CANCEL = true;
export const WITHOUT_CANCEL = false;

const NO_POSITION = 0;

function destroyHierarchy(world: World, buffer: EntityCommandBuffer, entity: Entity): void {
    const children = childEntitiesOf(world, entity);
    for (let i = 0; i < children.length; i++) destroyHierarchy(world, buffer, children[i]);
    buffer.destroyEntity(entity);
}

function canTakeFocus(world: World, entity: Entity): boolean {
    const entityManager = world.entityManager;
    return entity !== NULL_ENTITY && acceptsUiInput(entityManager, entity) && focusSettingsOf(entityManager, entity) !== undefined;
}

function returnFocus(world: World, focus: UiFocus, anchor: Entity): void {
    if (canTakeFocus(world, anchor)) focus.focus(anchor, focus.focusVisible);
    else focus.blur();
}

export function closeUiPopup(world: World, popupEntity: Entity, emitsCancel: boolean): void {
    const entityManager = world.entityManager;
    if (!entityManager.exists(popupEntity)) return;
    const popup = entityManager.getComponent<UiPopup>(popupEntity, UiPopup);
    if (popup === undefined || popup.closing) return;
    popup.closing = true;
    const resources = world.resources;
    const focus = resources.getOrCreate(UiFocus);
    if (isWithinEntity(world, focus.focused, popupEntity)) returnFocus(world, focus, popup.anchor);
    if (emitsCancel) resources.getOrCreate(UiEvents).emit("cancel", popupEntity, popupEntity, NO_POSITION, NO_POSITION);
    destroyHierarchy(world, world.getOrCreateSystem(EntityCommandBufferSystem).getEntityCommandBuffer(), popupEntity);
}
