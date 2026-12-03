import {commandBufferOf, NULL_ENTITY} from "../../core";
import type {Entity, World} from "../../core";
import {UiBox} from "../node/uiBox";
import {UiFocus} from "../input/uiFocus";
import {uiTextMetricsOf} from "../node/uiLayoutHooks";
import {WITHOUT_CANCEL} from "../popup/uiHierarchyClose";
import {UiMenu} from "./uiMenu";
import {menuCheckColumns, menuTrailingUnits} from "./uiMenuColumns";
import {isMenuSeparator, nextMenuRow, opensSubmenu, submenuItemsOf} from "./uiMenuItem";
import type {UiMenuItem} from "./uiMenuItem";
import {closeSubmenuOf, disabledReasonOf, focusMenu, menuOfFocus, menuRowComponents, menuRowNameOf, menuThemeOf, syncMenuRowLook} from "./uiMenuPopup";
import {UiMenuState} from "./uiMenuState";
import {UiPopup} from "../popup/uiPopup";
import {isRowIndex, NO_ROW_INDEX} from "../list/uiRowIndex";
import {UiText} from "../node/uiText";
import {UiTooltip} from "../popup/uiTooltip";

const NO_ID = undefined;

function itemIdAt(items: readonly UiMenuItem[], index: number): string | undefined {
    return isRowIndex(index, items.length) && !isMenuSeparator(items[index]) ? items[index].id : NO_ID;
}

function indexOfItem(items: readonly UiMenuItem[], id: string | undefined): number {
    if (id === NO_ID) return NO_ROW_INDEX;
    return items.findIndex(item => !isMenuSeparator(item) && item.id === id);
}

function remappedRow(items: readonly UiMenuItem[], id: string | undefined, previous: number): number {
    const kept = indexOfItem(items, id);
    if (kept !== NO_ROW_INDEX) return kept;
    if (previous === NO_ROW_INDEX || items.length === 0) return NO_ROW_INDEX;
    const clamped = Math.min(previous, items.length - 1);
    return isMenuSeparator(items[clamped]) ? nextMenuRow(items, clamped) : clamped;
}

function reconciledRows(world: World, menuEntity: Entity, owner: Entity, state: Readonly<UiMenuState>, items: readonly UiMenuItem[]): Entity[] {
    const entityManager = world.entityManager;
    const theme = menuThemeOf(world);
    const checkColumns = menuCheckColumns(items, theme), trailingColumns = menuTrailingUnits(items, theme, uiTextMetricsOf(world));
    const rows = state.rows, kept = Math.min(rows.length, items.length);
    const buffer = commandBufferOf(world);
    for (let i = kept; i < rows.length; i++) buffer.destroyEntity(rows[i]);
    for (let i = 0; i < kept; i++) {
        const box = entityManager.getComponent<UiBox>(rows[i], UiBox), text = entityManager.getComponent<UiText>(rows[i], UiText);
        if (box !== undefined && text !== undefined) syncMenuRowLook(box, text, items[i], i === state.highlighted, theme, checkColumns, trailingColumns);
        const tooltip = entityManager.getComponent<UiTooltip>(rows[i], UiTooltip), reason = disabledReasonOf(items[i]);
        if (tooltip !== undefined && tooltip.text !== reason) tooltip.text = reason;
    }
    const rowName = menuRowNameOf(world, owner);
    const reconciled = rows.slice(0, kept);
    for (let i = kept; i < items.length; i++) {
        reconciled.push(buffer.createEntity(rowName, menuRowComponents(items[i], i, menuEntity, i === state.highlighted, theme, checkColumns, trailingColumns)));
    }
    return reconciled;
}

function reconcileSubmenu(world: World, menuEntity: Entity, state: UiMenuState, items: readonly UiMenuItem[], openerId: string | undefined): void {
    if (state.submenu === NULL_ENTITY) return;
    const entityManager = world.entityManager;
    const index = indexOfItem(items, openerId);
    const opener = isRowIndex(index, state.rows.length) ? state.rows[index] : NULL_ENTITY;
    const stillOpens = index !== NO_ROW_INDEX && opensSubmenu(items[index]);
    if (!stillOpens || state.submenuPending || opener === NULL_ENTITY || !entityManager.exists(opener)) {
        closeSubmenuOf(world, menuEntity, WITHOUT_CANCEL);
        return;
    }
    state.submenuRow = index;
    const submenu = state.submenu;
    const popup = entityManager.getComponent<UiPopup>(submenu, UiPopup);
    if (popup !== undefined && popup.anchor !== opener) popup.anchor = opener;
    const menu = entityManager.getComponent<UiMenu>(submenu, UiMenu);
    const subItems = submenuItemsOf(items[index]);
    if (menu === undefined || menu.items === subItems) return;
    menu.items = subItems;
    rebuildMenuRows(world, submenu);
}

export function rebuildMenuRows(world: World, menuEntity: Entity): void {
    const entityManager = world.entityManager;
    const menu = entityManager.getComponent<UiMenu>(menuEntity, UiMenu);
    const state = entityManager.getComponent<UiMenuState>(menuEntity, UiMenuState);
    if (menu === undefined || state === undefined || menu.items === state.builtItems) return;
    const previous = state.builtItems, items = menu.items;
    const highlightedId = itemIdAt(previous, state.highlighted);
    const openerId = state.submenu === NULL_ENTITY ? NO_ID : itemIdAt(previous, state.submenuRow);
    const focus = world.resources.getOrCreate(UiFocus);
    const visible = focus.focusVisible;
    const focusInside = menuOfFocus(world, focus.focused) === menuEntity;
    state.builtItems = items;
    state.highlighted = remappedRow(items, highlightedId, state.highlighted);
    state.rows = reconciledRows(world, menuEntity, menu.owner, state, items);
    reconcileSubmenu(world, menuEntity, state, items, openerId);
    if (focusInside) focusMenu(world, menuEntity, visible);
}
