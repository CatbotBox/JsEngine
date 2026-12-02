import {NULL_ENTITY} from "../../core";
import type {Entity, World} from "../../core";
import {KEYBOARD_FOCUS, UiFocus} from "../input/uiFocus";
import {canTakeUiFocus, EMITS_CANCEL, WITHOUT_CANCEL} from "../popup/uiHierarchyClose";
import {isBelowTrap} from "../input/uiInputRoots";
import {acceptsUiInput} from "../input/uiInputTarget";
import {UiMenuBar} from "./uiMenuBar";
import {UiMenuBarState} from "./uiMenuBarState";
import {UiMenuBarTitle} from "./uiMenuBarTitle";
import {firstMenuRow} from "./uiMenuItem";
import {UiMenu} from "./uiMenu";
import {closeSpawnedMenu, closeUiMenu, menuChainOwnerOf, spawnUiMenu} from "./uiMenuPopup";
import {NO_MENU_ROWS, UiMenuState} from "./uiMenuState";
import {UiPopup} from "../popup/uiPopup";
import {popupChainRootOf} from "../popup/uiPopupChain";
import {popupContaining} from "../popup/uiPopupScope";
import {FIRST_ROW_INDEX, isRowIndex, NO_ROW_INDEX} from "../list/uiRowIndex";
import {UiTreeIndex} from "../node/uiTreeIndex";

export const NEXT_MENU = 1;
export const PREVIOUS_MENU = -1;

function wrappedIndex(index: number, step: number, count: number): number {
    return ((index + step) % count + count) % count;
}

export function forgetMenuBarMenu(state: UiMenuBarState): void {
    state.menu = NULL_ENTITY;
    state.menuRows = NO_MENU_ROWS;
    state.open = NO_ROW_INDEX;
    state.menuPending = false;
}

export function closeMenuBarMenu(world: World, bar: Entity, emitsCancel: boolean): void {
    const state = world.entityManager.getComponent<UiMenuBarState>(bar, UiMenuBarState);
    if (state === undefined || state.menu === NULL_ENTITY) return;
    const menu = state.menu, rows = state.menuRows;
    forgetMenuBarMenu(state);
    closeSpawnedMenu(world, menu, rows, emitsCancel);
}

export function openMenuBarMenu(world: World, bar: Entity, index: number, highlightFirst: boolean): void {
    const entityManager = world.entityManager;
    const component = entityManager.getComponent<UiMenuBar>(bar, UiMenuBar);
    const state = entityManager.getComponent<UiMenuBarState>(bar, UiMenuBarState);
    if (component === undefined || state === undefined || !isRowIndex(index, component.menus.length) || !isRowIndex(index, state.titles.length)) return;
    closeMenuBarMenu(world, bar, WITHOUT_CANCEL);
    const items = component.menus[index].items;
    if (items.length === 0) return;
    const popup = new UiPopup();
    popup.anchor = state.titles[index];
    const menuState = new UiMenuState();
    menuState.highlighted = highlightFirst ? firstMenuRow(items) : NO_ROW_INDEX;
    menuState.returnFocus = state.returnFocus;
    const spawned = spawnUiMenu(world, bar, items, popup, menuState, bar);
    state.menu = spawned.root;
    state.menuRows = spawned.rows;
    state.open = index;
    state.menuPending = true;
}

export function switchMenuBarMenu(world: World, bar: Entity, step: number, highlightFirst: boolean): void {
    const state = world.entityManager.getComponent<UiMenuBarState>(bar, UiMenuBarState);
    if (state === undefined || state.open === NO_ROW_INDEX || state.titles.length === 0) return;
    openMenuBarMenu(world, bar, wrappedIndex(state.open, step, state.titles.length), highlightFirst);
}

export function focusMenuBarTitle(world: World, bar: Entity, index: number): void {
    const state = world.entityManager.getComponent<UiMenuBarState>(bar, UiMenuBarState);
    if (state === undefined || !isRowIndex(index, state.titles.length)) return;
    world.resources.getOrCreate(UiFocus).focus(state.titles[index], KEYBOARD_FOCUS);
}

export function focusNeighbourTitle(world: World, title: Readonly<UiMenuBarTitle>, step: number): void {
    const state = world.entityManager.getComponent<UiMenuBarState>(title.bar, UiMenuBarState);
    if (state === undefined || state.titles.length === 0) return;
    focusMenuBarTitle(world, title.bar, wrappedIndex(title.index, step, state.titles.length));
}

export function leaveMenuBar(world: World, bar: Entity): void {
    const state = world.entityManager.getComponent<UiMenuBarState>(bar, UiMenuBarState);
    if (state === undefined) return;
    closeMenuBarMenu(world, bar, EMITS_CANCEL);
    const focus = world.resources.getOrCreate(UiFocus);
    if (canTakeUiFocus(world, state.returnFocus)) focus.focus(state.returnFocus, focus.focusVisible);
    else focus.blur();
}

export function menuBarHolding(world: World, focused: Entity): Entity {
    const entityManager = world.entityManager;
    if (focused === NULL_ENTITY || !entityManager.exists(focused)) return NULL_ENTITY;
    const title = entityManager.getComponent<UiMenuBarTitle>(focused, UiMenuBarTitle);
    if (title !== undefined) return title.bar;
    const owner = menuChainOwnerOf(world, focused);
    return owner !== NULL_ENTITY && entityManager.getComponent<UiMenuBar>(owner, UiMenuBar) !== undefined ? owner : NULL_ENTITY;
}

export function firstMenuBar(world: World): Entity {
    const tree = world.resources.tryGet(UiTreeIndex);
    if (tree === undefined) return NULL_ENTITY;
    const entityManager = world.entityManager;
    const trap = world.resources.getOrCreate(UiFocus).trap;
    const entities = tree.entities;
    for (let node = 0; node < tree.count; node++) {
        const state = entityManager.getComponent<UiMenuBarState>(entities[node], UiMenuBarState);
        if (state === undefined || state.titles.length === 0 || !acceptsUiInput(entityManager, entities[node]) || isBelowTrap(tree, node, trap)) continue;
        return entities[node];
    }
    return NULL_ENTITY;
}

export function toggleMenuBarFocus(world: World, focused: Entity): boolean {
    const holding = menuBarHolding(world, focused);
    if (holding !== NULL_ENTITY) {
        leaveMenuBar(world, holding);
        return true;
    }
    const bar = firstMenuBar(world);
    if (bar === NULL_ENTITY) return false;
    const focus = world.resources.getOrCreate(UiFocus);
    const openMenu = popupContaining(world, focused);
    if (openMenu !== NULL_ENTITY && world.entityManager.getComponent<UiMenu>(openMenu, UiMenu) !== undefined) closeUiMenu(world, popupChainRootOf(world, openMenu), EMITS_CANCEL);
    world.entityManager.getComponent<UiMenuBarState>(bar, UiMenuBarState)!.returnFocus = focus.focused;
    focusMenuBarTitle(world, bar, FIRST_ROW_INDEX);
    return true;
}
