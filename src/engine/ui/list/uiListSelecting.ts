import type {Entity, World} from "../../core";
import type {Modifiers} from "../../input/inputEvent";
import {clickedSelection, retainedSelection} from "../selection/listSelection";
import type {ListSelection, SelectableRows, SelectionModifiers} from "../selection/listSelection";
import {UiEvents} from "../input/uiEvents";
import {UI_LIST_SELECTION_MODES, UiList} from "./uiList";
import type {UiListSelectionMode} from "./uiList";
import {listRowCountOf} from "./uiListRows";
import {NO_LIST_ROWS, UiListSelection} from "./uiListSelection";
import {UiListState} from "./uiListState";
import {FIRST_ROW_INDEX, isRowIndex, NO_ROW_INDEX} from "./uiRowIndex";

const SINGLE_ROW = 1;
const NO_ROWS = 0;
const NO_POSITION = 0;

class ListRowIndices implements SelectableRows<number> {
    public constructor(private readonly _count: number) {
    }

    public indexOf(index: number): number {
        return isRowIndex(index, this._count) ? index : NO_ROW_INDEX;
    }

    public slice(start: number, end: number): number[] {
        const rows: number[] = [];
        for (let index = start; index < end; index++) rows.push(index);
        return rows;
    }
}

function compareRows(a: number, b: number): number {
    return a - b;
}

function ascendingRows(rows: readonly number[]): number[] {
    const sorted = [...rows].sort(compareRows);
    let kept = 0;
    for (let i = 0; i < sorted.length; i++) {
        if (kept === 0 || sorted[i] !== sorted[kept - 1]) sorted[kept++] = sorted[i];
    }
    sorted.length = kept;
    return sorted;
}

function sameRows(a: readonly number[], b: readonly number[]): boolean {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
        if (a[i] !== b[i]) return false;
    }
    return true;
}

function listSelectionOf(selection: Readonly<UiListSelection>): ListSelection<number> {
    return {selected: selection.selected, anchor: selection.anchor === NO_ROW_INDEX ? undefined : selection.anchor};
}

function clickedListSelection(mode: UiListSelectionMode, count: number, current: ListSelection<number>, index: number, modifiers: SelectionModifiers): ListSelection<number> | undefined {
    if (mode === UI_LIST_SELECTION_MODES.none) return undefined;
    const rows = new ListRowIndices(count);
    if (mode === UI_LIST_SELECTION_MODES.multi) return clickedSelection(rows, current, index, modifiers);
    const single = clickedSelection(rows, current, index, {toggle: modifiers.toggle, extend: false});
    return single.selected.length > SINGLE_ROW ? {selected: [index], anchor: index} : single;
}

function storeSelection(selection: UiListSelection, next: ListSelection<number>): boolean {
    const anchor = next.anchor ?? NO_ROW_INDEX;
    if (selection.anchor !== anchor) selection.anchor = anchor;
    const selected = ascendingRows(next.selected);
    if (sameRows(selected, selection.selected)) return false;
    selection.selected = selected.length === NO_ROWS ? NO_LIST_ROWS : selected;
    return true;
}

function exceedsMode(mode: UiListSelectionMode, selectedCount: number): boolean {
    if (mode === UI_LIST_SELECTION_MODES.none) return selectedCount > NO_ROWS;
    return mode === UI_LIST_SELECTION_MODES.single && selectedCount > SINGLE_ROW;
}

function fittedToMode(mode: UiListSelectionMode, selection: Readonly<UiListSelection>, retained: ListSelection<number>): ListSelection<number> {
    if (!exceedsMode(mode, retained.selected.length)) return retained;
    if (mode === UI_LIST_SELECTION_MODES.none) return {selected: NO_LIST_ROWS, anchor: retained.anchor};
    const kept = retained.selected.includes(selection.cursor) ? selection.cursor : retained.selected[retained.selected.length - 1];
    return {selected: [kept], anchor: retained.anchor};
}

export function selectionModifiersFrom(modifiers: Modifiers): SelectionModifiers {
    return {toggle: modifiers.ctrl || modifiers.meta, extend: modifiers.shift};
}

function selectedRowsFit(selection: Readonly<UiListSelection>, mode: UiListSelectionMode, count: number): boolean {
    const selected = selection.selected;
    const pastEnd = (selected.length > NO_ROWS && selected[selected.length - 1] >= count) || selection.anchor >= count;
    return !pastEnd && !exceedsMode(mode, selected.length);
}

function rowsAscendingWithin(rows: readonly number[], count: number): boolean {
    let previous = NO_ROW_INDEX;
    for (let i = 0; i < rows.length; i++) {
        const index = rows[i];
        if (index <= previous || !isRowIndex(index, count)) return false;
        previous = index;
    }
    return true;
}

export function listSelectionFits(selection: Readonly<UiListSelection>, mode: UiListSelectionMode, count: number, rowsChecked: boolean): boolean {
    return selection.cursor < count && selectedRowsFit(selection, mode, count) && (rowsChecked || rowsAscendingWithin(selection.selected, count));
}

export function fitListSelection(selection: UiListSelection, mode: UiListSelectionMode, count: number): void {
    if (!selectedRowsFit(selection, mode, count) || !rowsAscendingWithin(selection.selected, count)) {
        const retained = retainedSelection(listSelectionOf(selection), index => isRowIndex(index, count));
        storeSelection(selection, fittedToMode(mode, selection, retained));
    }
    if (selection.cursor >= count) selection.cursor = count > NO_ROWS ? count - 1 : NO_ROW_INDEX;
}

export function scrollToListRow(world: World, list: Entity, index: number): void {
    const state = world.entityManager.getComponent<UiListState>(list, UiListState);
    if (state !== undefined && state.revealRow !== index) state.revealRow = index;
}

export function clickListRow(world: World, list: Entity, index: number, modifiers: SelectionModifiers, origin: Entity, x: number, y: number): void {
    const entityManager = world.entityManager;
    const component = entityManager.getComponent<UiList>(list, UiList);
    const selection = entityManager.getComponent<UiListSelection>(list, UiListSelection);
    if (component === undefined || selection === undefined) return;
    const count = listRowCountOf(component);
    if (!isRowIndex(index, count)) return;
    if (selection.cursor !== index) selection.cursor = index;
    const next = clickedListSelection(component.selection, count, listSelectionOf(selection), index, modifiers);
    if (next !== undefined && storeSelection(selection, next)) world.resources.getOrCreate(UiEvents).emit("change", list, origin, x, y);
    scrollToListRow(world, list, index);
}

export function moveListCursor(world: World, list: Entity, index: number): void {
    const entityManager = world.entityManager;
    const component = entityManager.getComponent<UiList>(list, UiList);
    const selection = entityManager.getComponent<UiListSelection>(list, UiListSelection);
    if (component === undefined || selection === undefined || !isRowIndex(index, listRowCountOf(component))) return;
    if (selection.cursor !== index) selection.cursor = index;
    scrollToListRow(world, list, index);
}

export function selectAllListRows(world: World, list: Entity, origin: Entity): boolean {
    const entityManager = world.entityManager;
    const component = entityManager.getComponent<UiList>(list, UiList);
    const selection = entityManager.getComponent<UiListSelection>(list, UiListSelection);
    if (component === undefined || selection === undefined || component.selection !== UI_LIST_SELECTION_MODES.multi) return false;
    const count = listRowCountOf(component);
    const every = new ListRowIndices(count).slice(FIRST_ROW_INDEX, count);
    if (storeSelection(selection, {selected: every, anchor: listSelectionOf(selection).anchor})) world.resources.getOrCreate(UiEvents).emit("change", list, origin, NO_POSITION, NO_POSITION);
    return true;
}

export function activateListRow(world: World, list: Entity, index: number, origin: Entity, x: number, y: number): void {
    const entityManager = world.entityManager;
    const component = entityManager.getComponent<UiList>(list, UiList);
    const selection = entityManager.getComponent<UiListSelection>(list, UiListSelection);
    if (component === undefined || selection === undefined || !isRowIndex(index, listRowCountOf(component))) return;
    selection.activated = index;
    world.resources.getOrCreate(UiEvents).emit("activate", list, origin, x, y).index = index;
}

export function selectListRow(world: World, list: Entity, index: number): void {
    const entityManager = world.entityManager;
    const component = entityManager.getComponent<UiList>(list, UiList);
    const selection = entityManager.getComponent<UiListSelection>(list, UiListSelection);
    if (component === undefined || selection === undefined || !isRowIndex(index, listRowCountOf(component))) return;
    if (selection.cursor !== index) selection.cursor = index;
    if (component.selection !== UI_LIST_SELECTION_MODES.none) storeSelection(selection, {selected: [index], anchor: index});
    scrollToListRow(world, list, index);
}

export function selectListRows(world: World, list: Entity, indices: readonly number[]): void {
    const entityManager = world.entityManager;
    const component = entityManager.getComponent<UiList>(list, UiList);
    const selection = entityManager.getComponent<UiListSelection>(list, UiListSelection);
    if (component === undefined || selection === undefined || component.selection === UI_LIST_SELECTION_MODES.none) return;
    const count = listRowCountOf(component);
    const valid = indices.filter(index => isRowIndex(index, count));
    const chosen = component.selection === UI_LIST_SELECTION_MODES.single ? valid.slice(-SINGLE_ROW) : valid;
    const last = chosen.length > NO_ROWS ? chosen[chosen.length - 1] : NO_ROW_INDEX;
    storeSelection(selection, {selected: chosen, anchor: last === NO_ROW_INDEX ? undefined : last});
    if (last !== NO_ROW_INDEX && selection.cursor !== last) selection.cursor = last;
}
