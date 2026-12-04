import {NULL_ENTITY} from "../../core";
import type {Entity, World} from "../../core";
import {UiPickerState} from "./uiPickerState";
import {UiPopup} from "../popup/uiPopup";
import {popupContaining} from "../popup/uiPopupScope";

export function pickerOfPopup(world: World, popupEntity: Entity): Entity {
    const entityManager = world.entityManager;
    if (popupEntity === NULL_ENTITY || !entityManager.exists(popupEntity)) return NULL_ENTITY;
    const popup = entityManager.getComponent<UiPopup>(popupEntity, UiPopup);
    if (popup === undefined || !entityManager.exists(popup.anchor)) return NULL_ENTITY;
    return entityManager.getComponent<UiPickerState>(popup.anchor, UiPickerState)?.popup === popupEntity ? popup.anchor : NULL_ENTITY;
}

export function pickerOfSearch(world: World, field: Entity): Entity {
    const picker = pickerOfPopup(world, popupContaining(world, field));
    if (picker === NULL_ENTITY) return NULL_ENTITY;
    return world.entityManager.getComponent<UiPickerState>(picker, UiPickerState)!.search === field ? picker : NULL_ENTITY;
}
