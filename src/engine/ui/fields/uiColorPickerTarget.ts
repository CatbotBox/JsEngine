import {NULL_ENTITY} from "../../core";
import type {Entity, World} from "../../core";
import {UiColorPicker} from "./uiColorPicker";
import {UI_COLOR_PICKER_PART_ROLES, UiColorPickerPart} from "./uiColorPickerPart";
import {acceptsUiInput} from "../input/uiInputTarget";
import {UiPopup} from "../popup/uiPopup";
import {popupContaining} from "../popup/uiPopupScope";

export function colorPickerPopupContaining(world: World, entity: Entity): Entity {
    const popup = popupContaining(world, entity);
    return popup !== NULL_ENTITY && world.entityManager.hasComponent(popup, UiColorPicker) ? popup : NULL_ENTITY;
}

export function isOpenColorPicker(world: World, popupEntity: Entity): boolean {
    const entityManager = world.entityManager;
    if (!entityManager.exists(popupEntity)) return false;
    const popup = entityManager.getComponent<UiPopup>(popupEntity, UiPopup);
    const picker = entityManager.getComponent<UiColorPicker>(popupEntity, UiColorPicker);
    return popup !== undefined && !popup.closing && picker !== undefined && acceptsUiInput(entityManager, picker.field);
}

export function colorPickerPartOf(world: World, entity: Entity): Readonly<UiColorPickerPart> | undefined {
    const entityManager = world.entityManager;
    if (entity === NULL_ENTITY || !entityManager.exists(entity)) return undefined;
    const part = entityManager.getComponent<UiColorPickerPart>(entity, UiColorPickerPart);
    return part !== undefined && isOpenColorPicker(world, part.picker) ? part : undefined;
}

export function colorGradientPartOf(world: World, entity: Entity): Readonly<UiColorPickerPart> | undefined {
    const part = colorPickerPartOf(world, entity);
    return part === undefined || part.role === UI_COLOR_PICKER_PART_ROLES.hex ? undefined : part;
}
