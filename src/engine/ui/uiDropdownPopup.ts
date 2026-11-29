import {EntityCommandBufferSystem, NULL_ENTITY} from "../core";
import type {Component, Entity, World} from "../core";
import {Children} from "../translation/children";
import {Parent} from "../translation/parent";
import {borderInsetOf} from "./layout/flexStyle";
import {UiBox} from "./uiBox";
import {UiDropdown} from "./uiDropdown";
import {OPTION_ROW_UNITS, optionBackground, optionForeground, revealedOptionScroll, visibleOptionRows} from "./uiDropdownOptions";
import {FIRST_DROPDOWN_OPTION, isDropdownOption} from "./uiDropdownSelection";
import {NO_OPTION_ROWS, UiDropdownState} from "./uiDropdownState";
import type {UiDropdownStyle} from "./uiDropdownStyle";
import {UiEvents} from "./uiEvents";
import {UiFocusable} from "./uiFocusable";
import {UiInteractable} from "./uiInteractable";
import {UiLayout} from "./uiLayout";
import {UiPopup} from "./uiPopup";
import {closeUiPopup} from "./uiPopupClose";
import {UiRect} from "./uiRect";
import {UiScroll} from "./uiScroll";
import {UiSize} from "./uiSize";
import {UiText} from "./uiText";
import {builtInUiTheme, UiTheme} from "./uiTheme";
import {NO_TYPED_PREFIX} from "./uiTypeAhead";

const UNNAMED_DROPDOWN = "dropdown";
const POPUP_NAME_SUFFIX = ".popup";
const OPTION_NAME_SUFFIX = ".option";
const BORDER_SIDES = 2;
const NO_WIDTH = 0;
const TOP_SCROLL = 0;

export function dropdownStyleOf(world: World): Readonly<UiDropdownStyle> {
    return (world.resources.tryGet(UiTheme) ?? builtInUiTheme()).dropdown;
}

function optionRow(label: string, highlighted: boolean, style: Readonly<UiDropdownStyle>, root: Entity): Component[] {
    const box = new UiBox();
    box.background = optionBackground(highlighted, style);
    const text = new UiText();
    text.text = label;
    text.foreground = optionForeground(highlighted, style);
    const layout = new UiLayout();
    layout.paddingLeft = style.optionPaddingX;
    layout.paddingRight = style.optionPaddingX;
    return [box, text, layout, new UiInteractable(), new Parent(root)];
}

function popupRoot(anchor: Entity, anchorWidth: number, highlighted: number, count: number, style: Readonly<UiDropdownStyle>, rows: readonly Entity[]): Component[] {
    const popup = new UiPopup();
    popup.anchor = anchor;
    popup.matchAnchorWidth = true;
    const box = new UiBox();
    box.background = style.popupBackground;
    box.border = style.popupBorder;
    box.borderColor = style.popupBorderColor;
    const visibleRows = visibleOptionRows(style, count);
    const size = new UiSize();
    size.minWidth = anchorWidth;
    size.maxHeight = visibleRows * OPTION_ROW_UNITS + BORDER_SIDES * borderInsetOf(box);
    const scroll = new UiScroll();
    scroll.axes = "vertical";
    scroll.scrollbar = count > visibleRows ? "always" : "never";
    scroll.scrollY = revealedOptionScroll(TOP_SCROLL, highlighted, visibleRows);
    return [popup, box, new UiLayout(), size, scroll, new UiFocusable(), new Children(...rows)];
}

export function openDropdownPopup(world: World, entity: Entity): void {
    const entityManager = world.entityManager;
    const dropdown = entityManager.getComponent<UiDropdown>(entity, UiDropdown);
    const state = entityManager.getComponent<UiDropdownState>(entity, UiDropdownState);
    if (dropdown === undefined || state === undefined || state.popup !== NULL_ENTITY) return;
    const options = dropdown.options, count = options.length;
    if (count === 0) return;
    const style = dropdownStyleOf(world);
    const highlighted = isDropdownOption(dropdown.selected, count) ? dropdown.selected : FIRST_DROPDOWN_OPTION;
    const name = entityManager.nameOf(entity) ?? UNNAMED_DROPDOWN;
    const buffer = world.getOrCreateSystem(EntityCommandBufferSystem).getEntityCommandBuffer();
    const root = buffer.createEntity(name + POPUP_NAME_SUFFIX);
    const rows = options.map((label, index) => buffer.createEntity(name + OPTION_NAME_SUFFIX, optionRow(label, index === highlighted, style, root)));
    const anchorWidth = entityManager.getComponent<UiRect>(entity, UiRect)?.width ?? NO_WIDTH;
    buffer.addComponents(root, popupRoot(entity, anchorWidth, highlighted, count, style, rows));
    state.popup = root;
    state.optionRows = rows;
    state.opening = true;
    state.highlighted = highlighted;
}

function cancelQueuedPopup(world: World, popup: Entity, rows: readonly Entity[]): void {
    const buffer = world.getOrCreateSystem(EntityCommandBufferSystem).getEntityCommandBuffer();
    for (let i = 0; i < rows.length; i++) buffer.destroyEntity(rows[i]);
    buffer.destroyEntity(popup);
}

export function closeDropdownPopup(world: World, entity: Entity, emitsCancel: boolean): void {
    const state = world.entityManager.getComponent<UiDropdownState>(entity, UiDropdownState);
    if (state === undefined || state.popup === NULL_ENTITY) return;
    const popup = state.popup, rows = state.optionRows;
    forgetDropdownPopup(state);
    if (world.entityManager.exists(popup)) closeUiPopup(world, popup, emitsCancel);
    else cancelQueuedPopup(world, popup, rows);
}

export function forgetDropdownPopup(state: UiDropdownState): void {
    state.popup = NULL_ENTITY;
    state.optionRows = NO_OPTION_ROWS;
    state.opening = false;
    state.typedPrefix = NO_TYPED_PREFIX;
}

export function chooseDropdownOption(world: World, entity: Entity, index: number, origin: Entity, x: number, y: number): void {
    const dropdown = world.entityManager.getComponent<UiDropdown>(entity, UiDropdown);
    if (dropdown === undefined || !isDropdownOption(index, dropdown.options.length) || index === dropdown.selected) return;
    dropdown.selected = index;
    world.resources.getOrCreate(UiEvents).emit("change", entity, origin, x, y);
}

export function revealHighlightedOption(world: World, entity: Entity): void {
    const entityManager = world.entityManager;
    const dropdown = entityManager.getComponent<UiDropdown>(entity, UiDropdown);
    const state = entityManager.getComponent<UiDropdownState>(entity, UiDropdownState);
    if (dropdown === undefined || state === undefined || state.popup === NULL_ENTITY || !entityManager.exists(state.popup)) return;
    const scroll = entityManager.getComponent<UiScroll>(state.popup, UiScroll);
    if (scroll === undefined) return;
    const scrollY = revealedOptionScroll(scroll.scrollY, state.highlighted, visibleOptionRows(dropdownStyleOf(world), dropdown.options.length));
    if (scrollY !== scroll.scrollY) scroll.scrollY = scrollY;
}

export function highlightDropdownOption(world: World, entity: Entity, index: number): void {
    const state = world.entityManager.getComponent<UiDropdownState>(entity, UiDropdownState);
    if (state !== undefined && state.highlighted !== index) state.highlighted = index;
}
