import {EntityCommandBufferSystem, NULL_ENTITY} from "../../core";
import type {Entity, World} from "../../core";
import {UiEvents} from "../input/uiEvents";
import {UiFocus} from "../input/uiFocus";
import {returnUiFocus, WITHOUT_CANCEL} from "../popup/uiHierarchyClose";
import {UiPicker} from "./uiPicker";
import {filteredPickerItems, pickerPopupWidth} from "./uiPickerItems";
import {pickerEmptyComponents, pickerListComponents, pickerPopupComponents, pickerSearchComponents} from "./uiPickerParts";
import {NO_PICKER_ITEMS, NO_PICKER_QUERY, UiPickerState} from "./uiPickerState";
import {pickerThemeOf} from "./uiPickerTheme";
import {closeUiPopup} from "../popup/uiPopupClose";
import {UiRect} from "../node/uiRect";
import {UiSize} from "../node/uiSize";
import {uiTextMetricsOf} from "../node/uiLayoutHooks";
import {isRowIndex} from "../list/uiRowIndex";

const UNNAMED_PICKER = "picker";
const POPUP_NAME_SUFFIX = ".popup";
const SEARCH_NAME_SUFFIX = ".search";
const LIST_NAME_SUFFIX = ".list";
const EMPTY_NAME_SUFFIX = ".empty";
const NO_WIDTH = 0;

function fittedPopupWidth(world: World, entity: Entity, picker: Readonly<UiPicker>): number {
    const anchorWidth = world.entityManager.getComponent<UiRect>(entity, UiRect)?.width ?? NO_WIDTH;
    return pickerPopupWidth(picker.items, anchorWidth, pickerThemeOf(world), uiTextMetricsOf(world));
}

export function openUiPicker(world: World, entity: Entity): void {
    const entityManager = world.entityManager;
    const picker = entityManager.getComponent<UiPicker>(entity, UiPicker);
    const state = entityManager.getComponent<UiPickerState>(entity, UiPickerState);
    if (picker === undefined || state === undefined || state.popup !== NULL_ENTITY) return;
    const theme = pickerThemeOf(world);
    const name = entityManager.nameOf(entity) ?? UNNAMED_PICKER;
    const buffer = world.getOrCreateSystem(EntityCommandBufferSystem).getEntityCommandBuffer();
    const root = buffer.createEntity(name + POPUP_NAME_SUFFIX);
    const search = buffer.createEntity(name + SEARCH_NAME_SUFFIX, pickerSearchComponents(picker, theme, root));
    const empty = buffer.createEntity(name + EMPTY_NAME_SUFFIX, pickerEmptyComponents(theme, root));
    const list = buffer.createEntity(name + LIST_NAME_SUFFIX);
    buffer.addComponents(list, pickerListComponents(entity, filteredPickerItems(picker.items, NO_PICKER_QUERY, theme), picker.highlighted, theme, root, {list, empty}, buffer));
    buffer.addComponents(root, pickerPopupComponents(entity, fittedPopupWidth(world, entity, picker), theme, [search, list, empty]));
    Object.assign(state, {popup: root, search, list, empty, opening: true, query: NO_PICKER_QUERY, filteredItems: picker.items});
    const focus = world.resources.getOrCreate(UiFocus);
    focus.focus(search, focus.focusVisible);
}

export function refitUiPickerPopup(world: World, entity: Entity): void {
    const entityManager = world.entityManager;
    const picker = entityManager.getComponent<UiPicker>(entity, UiPicker);
    const popup = entityManager.getComponent<UiPickerState>(entity, UiPickerState)?.popup ?? NULL_ENTITY;
    const size = popup === NULL_ENTITY || !entityManager.exists(popup) ? undefined : entityManager.getComponent<UiSize>(popup, UiSize);
    if (picker === undefined || size === undefined) return;
    const width = fittedPopupWidth(world, entity, picker);
    if (size.minWidth !== width) size.minWidth = width;
}

export function forgetUiPicker(state: UiPickerState): void {
    Object.assign(state, {popup: NULL_ENTITY, search: NULL_ENTITY, list: NULL_ENTITY, empty: NULL_ENTITY, opening: false, query: NO_PICKER_QUERY, filteredItems: NO_PICKER_ITEMS});
}

export function closeUiPicker(world: World, entity: Entity, emitsCancel: boolean): void {
    const state = world.entityManager.getComponent<UiPickerState>(entity, UiPickerState);
    if (state === undefined || state.popup === NULL_ENTITY) return;
    const popup = state.popup, spawned = [popup, state.search, state.list, state.empty];
    forgetUiPicker(state);
    if (world.entityManager.exists(popup)) {
        closeUiPopup(world, popup, emitsCancel);
        return;
    }
    const buffer = world.getOrCreateSystem(EntityCommandBufferSystem).getEntityCommandBuffer();
    for (let i = 0; i < spawned.length; i++) buffer.destroyEntity(spawned[i]);
    const focus = world.resources.getOrCreate(UiFocus);
    if (spawned.includes(focus.focused)) returnUiFocus(world, focus, entity);
}

export function chooseUiPickerItem(world: World, entity: Entity, item: number, origin: Entity, x: number, y: number): void {
    const picker = world.entityManager.getComponent<UiPicker>(entity, UiPicker);
    if (picker === undefined || !isRowIndex(item, picker.items.length) || picker.items[item].disabled) return;
    if (!picker.items[item].keepsOpen) {
        closeUiPicker(world, entity, WITHOUT_CANCEL);
        picker.chosen = item;
    }
    world.resources.getOrCreate(UiEvents).emit("submit", entity, origin, x, y).index = item;
}
