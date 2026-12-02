import {EntityCommandBufferSystem} from "../../core";
import type {Entity, World} from "../../core";
import {UiEvents} from "../input/uiEvents";
import {UiFocus} from "../input/uiFocus";
import {destroyUiHierarchy, returnUiFocus} from "./uiHierarchyClose";
import {UiPopup} from "./uiPopup";
import {UiPopupHooks} from "./uiPopupHooks";
import {isWithinEntity} from "./uiPopupScope";

export {EMITS_CANCEL, WITHOUT_CANCEL} from "./uiHierarchyClose";

const NO_POSITION = 0;

export function closeUiPopup(world: World, popupEntity: Entity, emitsCancel: boolean): void {
    const entityManager = world.entityManager;
    if (!entityManager.exists(popupEntity)) return;
    const popup = entityManager.getComponent<UiPopup>(popupEntity, UiPopup);
    if (popup === undefined || popup.closing) return;
    popup.closing = true;
    const resources = world.resources;
    resources.tryGet(UiPopupHooks)?.chains?.closeBelow(popupEntity, emitsCancel);
    const focus = resources.getOrCreate(UiFocus);
    if (isWithinEntity(world, focus.focused, popupEntity)) returnUiFocus(world, focus, popup.anchor);
    if (emitsCancel) resources.getOrCreate(UiEvents).emit("cancel", popupEntity, popupEntity, NO_POSITION, NO_POSITION);
    destroyUiHierarchy(world, world.getOrCreateSystem(EntityCommandBufferSystem).getEntityCommandBuffer(), popupEntity);
}
