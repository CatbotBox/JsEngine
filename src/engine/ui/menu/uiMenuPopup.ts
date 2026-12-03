import {commandBufferOf, NULL_ENTITY} from "../../core";
import type {Component, Entity, World} from "../../core";
import {TextColor} from "../../rendering/textColor";
import {parentEntityOf} from "../../scene/sceneHierarchy";
import {Children} from "../../translation/children";
import {Parent} from "../../translation/parent";
import {UiBlocksGameInput} from "../input/uiBlocksGameInput";
import {UiBox} from "../node/uiBox";
import {UiEvents} from "../input/uiEvents";
import {UiFocus} from "../input/uiFocus";
import {UiFocusable} from "../input/uiFocusable";
import {canTakeUiFocus, WITHOUT_CANCEL} from "../popup/uiHierarchyClose";
import {UiInteractable} from "../input/uiInteractable";
import {UiLayout} from "../node/uiLayout";
import {uiTextMetricsOf} from "../node/uiLayoutHooks";
import {UiMenu} from "./uiMenu";
import {menuCheckColumns, menuTrailingUnitsByRow} from "./uiMenuColumns";
import {choosesMenuItem, firstMenuRow, isCheckable, isMenuItemEnabled, isMenuSeparator, opensSubmenu, submenuItemsOf} from "./uiMenuItem";
import type {UiMenuItem} from "./uiMenuItem";
import {UiMenuRow} from "./uiMenuRow";
import {NO_MENU_ROWS, UiMenuState} from "./uiMenuState";
import {builtInUiMenuTheme, UI_MENU_CHECK_INDENTS, UiMenuTheme} from "./uiMenuTheme";
import {UI_POPUP_SIDE_PLACEMENTS, UiPopup} from "../popup/uiPopup";
import {UI_SIZE_MODES} from "../layout/flexStyle";
import {closeUiPopupChain, isChainedBelow, popupChainRootOf} from "../popup/uiPopupChain";
import {closeUiPopup} from "../popup/uiPopupClose";
import {popupContaining} from "../popup/uiPopupScope";
import {isRowIndex, NO_ROW_INDEX} from "../list/uiRowIndex";
import {UiScale} from "../node/uiScale";
import {UiSize} from "../node/uiSize";
import {UiText} from "../node/uiText";
import {UiTooltip} from "../popup/uiTooltip";

export const HIGHLIGHTS_FIRST = true;
export const HIGHLIGHTS_NONE = false;
export const TAKES_FOCUS = true;
export const KEEPS_FOCUS = false;
export const FROM_KEYBOARD = true;
export const FROM_POINTER = false;

const UNNAMED_OWNER = "owner";
const MENU_NAME_SUFFIX = ".menu";
const ITEM_NAME_SUFFIX = ".menuItem";
const NOT_IN_TAB_ORDER = -1;
const NO_POSITION = 0;
const NO_COLUMNS = 0;
const NO_PADDING = 0;
const NO_TEXT = "";
const NO_SCALE: readonly Component[] = [];

export interface SpawnedMenu {
    readonly root: Entity;
    readonly rows: readonly Entity[];
}

export function menuThemeOf(world: World): Readonly<UiMenuTheme> {
    return world.resources.tryGet(UiMenuTheme) ?? builtInUiMenuTheme();
}

export function menuRowBackground(highlighted: boolean, theme: Readonly<UiMenuTheme>): TextColor {
    return highlighted ? theme.highlightBackground : TextColor.DEFAULT;
}

export function menuRowForeground(item: UiMenuItem, highlighted: boolean, theme: Readonly<UiMenuTheme>): TextColor {
    if (!isMenuItemEnabled(item)) return theme.disabledForeground;
    return highlighted ? theme.highlightForeground : theme.foreground;
}

export function applyMenuBox(box: UiBox, theme: Readonly<UiMenuTheme>): void {
    if (box.background !== theme.background) box.background = theme.background;
    if (box.border !== theme.border) box.border = theme.border;
    if (box.borderColor !== theme.borderColor) box.borderColor = theme.borderColor;
    if (box.cornerRadius !== theme.cornerRadius) box.cornerRadius = theme.cornerRadius;
}

export function applyMenuMinWidth(size: UiSize, theme: Readonly<UiMenuTheme>): void {
    if (size.minWidth !== theme.popupMinWidth) size.minWidth = theme.popupMinWidth;
}

export function disabledReasonOf(item: UiMenuItem): string {
    return item.disabled === true ? item.disabledReason ?? NO_TEXT : NO_TEXT;
}

function indentsCheck(item: UiMenuItem, theme: Readonly<UiMenuTheme>): boolean {
    return theme.checkIndent === UI_MENU_CHECK_INDENTS.menu || isCheckable(item);
}

export function syncMenuRowLook(box: UiBox, text: UiText, item: UiMenuItem, highlighted: boolean, theme: Readonly<UiMenuTheme>, checkColumns: number, trailingColumns: number): void {
    const separator = isMenuSeparator(item);
    const label = separator ? NO_TEXT : item.label;
    const leading = separator || !indentsCheck(item, theme) ? NO_COLUMNS : checkColumns, trailing = separator ? NO_COLUMNS : trailingColumns;
    const background = separator ? TextColor.DEFAULT : menuRowBackground(highlighted, theme), foreground = menuRowForeground(item, highlighted, theme);
    if (box.background !== background) box.background = background;
    if (text.text !== label) text.text = label;
    if (text.foreground !== foreground) text.foreground = foreground;
    if (text.leadingColumns !== leading) text.leadingColumns = leading;
    if (text.trailingColumns !== trailing) text.trailingColumns = trailing;
}

export function syncMenuTitleSpacing(layout: UiLayout, theme: Readonly<UiMenuTheme>): void {
    if (layout.paddingLeft !== theme.titlePaddingX) layout.paddingLeft = theme.titlePaddingX;
    if (layout.paddingRight !== theme.titlePaddingX) layout.paddingRight = theme.titlePaddingX;
    if (layout.paddingTop !== theme.titlePaddingY) layout.paddingTop = theme.titlePaddingY;
    if (layout.paddingBottom !== theme.titlePaddingY) layout.paddingBottom = theme.titlePaddingY;
}

export function syncMenuRowSpacing(layout: UiLayout, size: UiSize, item: UiMenuItem, theme: Readonly<UiMenuTheme>): void {
    const separator = isMenuSeparator(item);
    const paddingY = separator ? NO_PADDING : theme.rowPaddingY, heightMode = separator ? UI_SIZE_MODES.fixed : UI_SIZE_MODES.fit;
    if (layout.paddingLeft !== theme.paddingX) layout.paddingLeft = theme.paddingX;
    if (layout.paddingRight !== theme.paddingX) layout.paddingRight = theme.paddingX;
    if (layout.paddingTop !== paddingY) layout.paddingTop = paddingY;
    if (layout.paddingBottom !== paddingY) layout.paddingBottom = paddingY;
    if (size.heightMode !== heightMode) size.heightMode = heightMode;
    if (size.height !== theme.separatorRows) size.height = theme.separatorRows;
}

export function syncMenuRowParts(world: World, row: Entity, item: UiMenuItem, highlighted: boolean, theme: Readonly<UiMenuTheme>, checkColumns: number, trailingColumns: number): void {
    const entityManager = world.entityManager;
    const box = entityManager.getComponent<UiBox>(row, UiBox), text = entityManager.getComponent<UiText>(row, UiText);
    const layout = entityManager.getComponent<UiLayout>(row, UiLayout), size = entityManager.getComponent<UiSize>(row, UiSize);
    if (box !== undefined && text !== undefined) syncMenuRowLook(box, text, item, highlighted, theme, checkColumns, trailingColumns);
    if (layout !== undefined && size !== undefined) syncMenuRowSpacing(layout, size, item, theme);
}

function sceneRootOf(world: World, entity: Entity): Entity {
    let root = entity;
    for (let parent = parentEntityOf(world, entity); parent !== undefined; parent = parentEntityOf(world, parent)) root = parent;
    return root;
}

function scaleCopiedFrom(world: World, source: Entity): readonly Component[] {
    const entityManager = world.entityManager;
    if (source === NULL_ENTITY || !entityManager.exists(source)) return NO_SCALE;
    const scale = entityManager.getComponent<UiScale>(sceneRootOf(world, source), UiScale);
    if (scale === undefined) return NO_SCALE;
    const copy = new UiScale();
    copy.scale = scale.scale;
    return [copy];
}

function popupLayout(theme: Readonly<UiMenuTheme>): UiLayout {
    const paddingX = theme.popupPaddingX, paddingY = theme.popupPaddingY;
    return Object.assign(new UiLayout(), {paddingLeft: paddingX, paddingRight: paddingX, paddingTop: paddingY, paddingBottom: paddingY});
}

function outOfTabOrder(): UiFocusable {
    const focusable = new UiFocusable();
    focusable.tabIndex = NOT_IN_TAB_ORDER;
    return focusable;
}

export function menuRowNameOf(world: World, owner: Entity): string {
    return (world.entityManager.nameOf(owner) ?? UNNAMED_OWNER) + ITEM_NAME_SUFFIX;
}

export function menuRowComponents(item: UiMenuItem, index: number, root: Entity, highlighted: boolean, theme: Readonly<UiMenuTheme>, checkColumns: number, trailingColumns: number): Component[] {
    const row = new UiMenuRow();
    row.menu = root;
    row.index = index;
    const layout = new UiLayout(), size = new UiSize();
    syncMenuRowSpacing(layout, size, item, theme);
    const box = new UiBox(), text = new UiText();
    box.cornerRadius = theme.rowCornerRadius;
    syncMenuRowLook(box, text, item, highlighted, theme, checkColumns, trailingColumns);
    const focusable = outOfTabOrder();
    focusable.focusOnClick = false;
    const tooltip = new UiTooltip();
    tooltip.text = disabledReasonOf(item);
    return [row, text, layout, size, box, new UiInteractable(), focusable, tooltip, new Parent(root)];
}

export function spawnUiMenu(world: World, owner: Entity, items: readonly UiMenuItem[], popup: UiPopup, state: UiMenuState, scaleSource: Entity): SpawnedMenu {
    const theme = menuThemeOf(world);
    const buffer = commandBufferOf(world);
    const root = buffer.createEntity((world.entityManager.nameOf(owner) ?? UNNAMED_OWNER) + MENU_NAME_SUFFIX);
    const checkColumns = menuCheckColumns(items, theme), trailing = menuTrailingUnitsByRow(items, theme, uiTextMetricsOf(world));
    const rowName = menuRowNameOf(world, owner);
    const rows = items.map((item, index) => buffer.createEntity(rowName, menuRowComponents(item, index, root, index === state.highlighted, theme, checkColumns, trailing[index])));
    state.rows = rows;
    state.builtItems = items;
    const menu = new UiMenu();
    menu.owner = owner;
    menu.items = items;
    const box = new UiBox(), size = new UiSize();
    applyMenuBox(box, theme);
    applyMenuMinWidth(size, theme);
    const components = [popup, menu, state, box, size, popupLayout(theme), outOfTabOrder(), new UiBlocksGameInput(), new Children(...rows)];
    buffer.addComponents(root, [...components, ...scaleCopiedFrom(world, scaleSource)]);
    if (state.takesFocus) {
        const focus = world.resources.getOrCreate(UiFocus);
        focus.focus(isRowIndex(state.highlighted, rows.length) ? rows[state.highlighted] : root, focus.focusVisible);
    }
    return {root, rows};
}

export function openUiContextMenu(world: World, owner: Entity, items: readonly UiMenuItem[], x: number, y: number): Entity {
    if (items.length === 0) return NULL_ENTITY;
    const popup = new UiPopup();
    popup.placement = UI_POPUP_SIDE_PLACEMENTS.point;
    popup.pointX = x;
    popup.pointY = y;
    const state = new UiMenuState();
    state.returnFocus = world.resources.getOrCreate(UiFocus).focused;
    return spawnUiMenu(world, owner, items, popup, state, owner).root;
}

export function closeSpawnedMenu(world: World, root: Entity, rows: readonly Entity[], emitsCancel: boolean): void {
    if (world.entityManager.exists(root)) {
        closeUiPopup(world, root, emitsCancel);
        return;
    }
    const buffer = commandBufferOf(world);
    for (let i = 0; i < rows.length; i++) buffer.destroyEntity(rows[i]);
    buffer.destroyEntity(root);
    const focus = world.resources.getOrCreate(UiFocus);
    if (focusesSpawnedMenu(focus.focused, root, rows)) focus.blur();
}

function focusesSpawnedMenu(focused: Entity, root: Entity, rows: readonly Entity[]): boolean {
    return focused === root || rows.includes(focused);
}

export function forgetSubmenu(state: UiMenuState): void {
    state.submenu = NULL_ENTITY;
    state.submenuRows = NO_MENU_ROWS;
    state.submenuRow = NO_ROW_INDEX;
    state.submenuPending = false;
}

export function holdsMenuFocus(world: World, menu: Entity, focused: Entity): boolean {
    const holder = popupContaining(world, focused);
    return holder !== NULL_ENTITY && (holder === menu || isChainedBelow(world, holder, menu));
}

export function menuOfFocus(world: World, focused: Entity): Entity {
    const entityManager = world.entityManager;
    if (focused === NULL_ENTITY || !entityManager.exists(focused)) return NULL_ENTITY;
    if (entityManager.getComponent<UiMenu>(focused, UiMenu) !== undefined) return focused;
    return entityManager.getComponent<UiMenuRow>(focused, UiMenuRow)?.menu ?? NULL_ENTITY;
}

export function focusMenu(world: World, menu: Entity, visible: boolean): void {
    const entityManager = world.entityManager;
    const state = entityManager.getComponent<UiMenuState>(menu, UiMenuState);
    if (state === undefined) return;
    const row = isRowIndex(state.highlighted, state.rows.length) ? state.rows[state.highlighted] : NULL_ENTITY;
    world.resources.getOrCreate(UiFocus).focus(row !== NULL_ENTITY && entityManager.exists(row) ? row : menu, visible);
}

export function closeSubmenuOf(world: World, menu: Entity, emitsCancel: boolean): void {
    const state = world.entityManager.getComponent<UiMenuState>(menu, UiMenuState);
    if (state === undefined || state.submenu === NULL_ENTITY) return;
    const submenu = state.submenu, rows = state.submenuRows;
    const focus = world.resources.getOrCreate(UiFocus);
    const visible = focus.focusVisible;
    const focusInside = holdsMenuFocus(world, submenu, focus.focused) || focusesSpawnedMenu(focus.focused, submenu, rows);
    forgetSubmenu(state);
    closeSpawnedMenu(world, submenu, rows, emitsCancel);
    if (focusInside) focusMenu(world, menu, visible);
}

export function closeUiMenu(world: World, menu: Entity, emitsCancel: boolean): void {
    const entityManager = world.entityManager;
    const popup = entityManager.getComponent<UiPopup>(menu, UiPopup);
    if (popup === undefined || popup.closing) return;
    const parent = popup.parentPopup;
    const parentState = parent === NULL_ENTITY ? undefined : entityManager.getComponent<UiMenuState>(parent, UiMenuState);
    if (parentState !== undefined && parentState.submenu === menu) {
        closeSubmenuOf(world, parent, emitsCancel);
        return;
    }
    const focus = world.resources.getOrCreate(UiFocus);
    const visible = focus.focusVisible;
    const focusInside = holdsMenuFocus(world, menu, focus.focused);
    const returnFocus = entityManager.getComponent<UiMenuState>(menu, UiMenuState)?.returnFocus ?? NULL_ENTITY;
    closeUiPopup(world, menu, emitsCancel);
    if (focusInside && focus.focused === NULL_ENTITY && canTakeUiFocus(world, returnFocus)) focus.focus(returnFocus, visible);
}

export function highlightMenuRow(world: World, menu: Entity, index: number, visible: boolean): void {
    const state = world.entityManager.getComponent<UiMenuState>(menu, UiMenuState);
    if (state === undefined) return;
    if (state.highlighted !== index) state.highlighted = index;
    if (menuOfFocus(world, world.resources.getOrCreate(UiFocus).focused) === menu) focusMenu(world, menu, visible);
}

function enterOpenSubmenu(world: World, submenu: Entity, highlightFirst: boolean, takesFocus: boolean): void {
    const entityManager = world.entityManager;
    const menu = entityManager.getComponent<UiMenu>(submenu, UiMenu);
    const state = entityManager.getComponent<UiMenuState>(submenu, UiMenuState);
    if (menu === undefined || state === undefined) return;
    if (highlightFirst && state.highlighted === NO_ROW_INDEX) state.highlighted = firstMenuRow(menu.items);
    if (takesFocus) focusMenu(world, submenu, world.resources.getOrCreate(UiFocus).focusVisible);
}

export function openSubmenu(world: World, menuEntity: Entity, index: number, highlightFirst: boolean, takesFocus: boolean): void {
    const entityManager = world.entityManager;
    const menu = entityManager.getComponent<UiMenu>(menuEntity, UiMenu);
    const state = entityManager.getComponent<UiMenuState>(menuEntity, UiMenuState);
    if (menu === undefined || state === undefined || !isRowIndex(index, menu.items.length)) return;
    const item = menu.items[index];
    if (!opensSubmenu(item)) return;
    if (state.highlighted !== index) state.highlighted = index;
    if (state.submenu !== NULL_ENTITY) {
        if (state.submenuRow === index) {
            enterOpenSubmenu(world, state.submenu, highlightFirst, takesFocus);
            return;
        }
        closeSubmenuOf(world, menuEntity, WITHOUT_CANCEL);
    }
    const items = submenuItemsOf(item);
    const popup = new UiPopup();
    popup.placement = UI_POPUP_SIDE_PLACEMENTS.rightOf;
    popup.anchor = state.rows[index];
    popup.parentPopup = menuEntity;
    const childState = new UiMenuState();
    childState.highlighted = highlightFirst ? firstMenuRow(items) : NO_ROW_INDEX;
    childState.takesFocus = takesFocus;
    const spawned = spawnUiMenu(world, menu.owner, items, popup, childState, menuEntity);
    state.submenu = spawned.root;
    state.submenuRows = spawned.rows;
    state.submenuRow = index;
    state.submenuPending = true;
}

export function chooseMenuRow(world: World, menuEntity: Entity, index: number): boolean {
    const entityManager = world.entityManager;
    const menu = entityManager.getComponent<UiMenu>(menuEntity, UiMenu);
    const state = entityManager.getComponent<UiMenuState>(menuEntity, UiMenuState);
    if (menu === undefined || state === undefined || !isRowIndex(index, menu.items.length) || !choosesMenuItem(menu.items[index])) return false;
    const root = popupChainRootOf(world, menuEntity);
    const returnFocus = entityManager.getComponent<UiMenuState>(root, UiMenuState)?.returnFocus ?? NULL_ENTITY;
    const focus = world.resources.getOrCreate(UiFocus);
    const visible = focus.focusVisible;
    const focusInside = holdsMenuFocus(world, root, focus.focused);
    world.resources.getOrCreate(UiEvents).emit("choose", menu.owner, state.rows[index] ?? menuEntity, NO_POSITION, NO_POSITION).id = menu.items[index].id;
    closeUiPopupChain(world, menuEntity, WITHOUT_CANCEL);
    if (!focusInside) return true;
    if (canTakeUiFocus(world, returnFocus)) focus.focus(returnFocus, visible);
    else focus.blur();
    return true;
}

export function activateMenuRow(world: World, menuEntity: Entity, index: number, fromKeyboard: boolean): void {
    const menu = world.entityManager.getComponent<UiMenu>(menuEntity, UiMenu);
    if (menu === undefined || !isRowIndex(index, menu.items.length)) return;
    if (!opensSubmenu(menu.items[index])) {
        chooseMenuRow(world, menuEntity, index);
        return;
    }
    if (fromKeyboard) openSubmenu(world, menuEntity, index, HIGHLIGHTS_FIRST, TAKES_FOCUS);
    else openSubmenu(world, menuEntity, index, HIGHLIGHTS_NONE, KEEPS_FOCUS);
}

export function menuChainOwnerOf(world: World, entity: Entity): Entity {
    const popup = popupContaining(world, entity);
    if (popup === NULL_ENTITY) return NULL_ENTITY;
    return world.entityManager.getComponent<UiMenu>(popupChainRootOf(world, popup), UiMenu)?.owner ?? NULL_ENTITY;
}
