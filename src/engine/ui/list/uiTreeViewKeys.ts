import {NULL_ENTITY} from "../../core";
import type {Entity, World} from "../../core";
import type {KeyDownEvent} from "../../input/inputEvent";
import {Key} from "../../input/key";
import {PLAIN_CLICK} from "../selection/listSelection";
import {UI_DROP_ZONES} from "../tree/hierarchyDrop";
import type {UiDropZone} from "../tree/hierarchyDrop";
import {NO_PARENT_ROW} from "../tree/treeRows";
import type {TreeRow} from "../tree/treeRows";
import {UiEvents} from "../input/uiEvents";
import {acceptsUiInput} from "../input/uiInputTarget";
import type {UiKeyHandler} from "../input/uiKeyHandlers";
import {clickListRow} from "./uiListSelecting";
import {UiListSelection} from "./uiListSelection";
import {isRowIndex, NO_ROW_INDEX} from "./uiRowIndex";
import {allowsTreeDrop} from "./uiTreeDrop";
import {setTreeNodeExpanded, treeKeysAt, treeRowAt} from "./uiTreeNodes";
import {UiTreeView} from "./uiTreeView";
import type {UiTreeKey} from "./uiTreeView";
import {UiTreeViewState} from "./uiTreeViewState";

const CONSUMED = true;
const NOT_CONSUMED = false;
const NO_POSITION = 0;
const COLLAPSED = false;
const EXPANDED = true;
const NEXT_ROW = 1;

interface TreeMoveDestination {
    readonly index: number;
    readonly zone: UiDropZone;
}

type TreeRows = readonly TreeRow<UiTreeKey>[];

const ROW_ORDER = (a: number, b: number): number => a - b;

function hasModifier(event: KeyDownEvent): boolean {
    return event.ctrl || event.alt || event.shift || event.meta;
}

function isMoveChord(event: KeyDownEvent): boolean {
    return (event.key === Key.Up || event.key === Key.Down) && event.alt && !event.ctrl && !event.shift && !event.meta;
}

function shownSiblingBefore(rows: TreeRows, index: number, skipped: ReadonlySet<UiTreeKey>): number {
    const parentRow = rows[index].parentRow;
    for (let at = index - 1; at > parentRow; at--) {
        if (rows[at].parentRow === parentRow && !skipped.has(rows[at].key)) return at;
    }
    return NO_ROW_INDEX;
}

function shownSiblingAfter(rows: TreeRows, index: number, skipped: ReadonlySet<UiTreeKey>): number {
    const {parentRow, depth} = rows[index];
    for (let at = index + 1; at < rows.length && rows[at].depth >= depth; at++) {
        if (rows[at].parentRow === parentRow && !skipped.has(rows[at].key)) return at;
    }
    return NO_ROW_INDEX;
}

function destinationAbove(rows: TreeRows, index: number, moved: ReadonlySet<UiTreeKey>): TreeMoveDestination | undefined {
    const previous = shownSiblingBefore(rows, index, moved);
    return previous === NO_ROW_INDEX ? undefined : {index: previous, zone: UI_DROP_ZONES.before};
}

function destinationBelow(rows: TreeRows, index: number, moved: ReadonlySet<UiTreeKey>): TreeMoveDestination | undefined {
    const next = shownSiblingAfter(rows, index, moved);
    if (next === NO_ROW_INDEX) return undefined;
    const anchor = shownSiblingAfter(rows, next, moved);
    if (anchor !== NO_ROW_INDEX) return {index: anchor, zone: UI_DROP_ZONES.before};
    const parentRow = rows[index].parentRow;
    return parentRow === NO_PARENT_ROW ? {index: NO_ROW_INDEX, zone: UI_DROP_ZONES.after} : {index: parentRow, zone: UI_DROP_ZONES.onto};
}

export class UiTreeViewKeys implements UiKeyHandler {
    public constructor(private readonly _world: World) {
    }

    public keyDown(event: KeyDownEvent, focused: Entity): boolean {
        if (isMoveChord(event)) return this.acceptsKeys(focused) && this.requestMove(focused, event.key === Key.Up);
        if ((event.key !== Key.Left && event.key !== Key.Right) || hasModifier(event) || !this.acceptsKeys(focused)) return NOT_CONSUMED;
        const cursor = this._world.entityManager.getComponent<UiListSelection>(focused, UiListSelection)!.cursor;
        const row = treeRowAt(this._world, focused, cursor);
        if (row === undefined) return NOT_CONSUMED;
        if (event.key === Key.Left) this.collapseOrLeave(focused, row);
        else this.expandOrEnter(focused, cursor, row);
        return CONSUMED;
    }

    private requestMove(view: Entity, upwards: boolean): boolean {
        const entityManager = this._world.entityManager;
        const state = entityManager.getComponent<UiTreeViewState>(view, UiTreeViewState)!;
        const selection = entityManager.getComponent<UiListSelection>(view, UiListSelection)!;
        const rows = state.rows;
        const cursor = selection.cursor;
        if (!isRowIndex(cursor, rows.length)) return NOT_CONSUMED;
        const keys = selection.isSelected(cursor) ? treeKeysAt(rows, [...selection.selected].sort(ROW_ORDER)) : [rows[cursor].key];
        const moved = new Set(keys);
        const destination = upwards ? destinationAbove(rows, cursor, moved) : destinationBelow(rows, cursor, moved);
        if (destination === undefined || !allowsTreeDrop(this._world, view, keys, destination.index, destination.zone)) return CONSUMED;
        state.movedKeys = keys;
        const move = this._world.resources.getOrCreate(UiEvents).emit("move", view, view, NO_POSITION, NO_POSITION);
        move.index = destination.index;
        move.zone = destination.zone;
        return CONSUMED;
    }

    private collapseOrLeave(view: Entity, row: TreeRow<UiTreeKey>): void {
        if (row.expanded) setTreeNodeExpanded(this._world, view, row.key, COLLAPSED);
        else if (row.parentRow !== NO_PARENT_ROW) clickListRow(this._world, view, row.parentRow, PLAIN_CLICK, view, NO_POSITION, NO_POSITION);
    }

    private expandOrEnter(view: Entity, cursor: number, row: TreeRow<UiTreeKey>): void {
        if (!row.hasChildren) return;
        if (!row.expanded) {
            setTreeNodeExpanded(this._world, view, row.key, EXPANDED);
            return;
        }
        const firstChild = cursor + NEXT_ROW;
        if (treeRowAt(this._world, view, firstChild)?.parentRow === cursor) clickListRow(this._world, view, firstChild, PLAIN_CLICK, view, NO_POSITION, NO_POSITION);
    }

    private acceptsKeys(focused: Entity): boolean {
        const entityManager = this._world.entityManager;
        if (focused === NULL_ENTITY || !entityManager.exists(focused) || !entityManager.hasComponent(focused, UiTreeView)) return false;
        return acceptsUiInput(entityManager, focused) && entityManager.hasComponent(focused, UiTreeViewState) && entityManager.hasComponent(focused, UiListSelection);
    }
}
