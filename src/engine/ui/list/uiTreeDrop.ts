import type {Entity, World} from "../../core";
import {dropTargetFor, isDropAllowed, UNPARENT_TARGET} from "../tree/hierarchyDrop";
import type {DropRow, DropTarget, ParentLookup, ReadonlySiblingLists, SiblingKey, UiDropZone} from "../tree/hierarchyDrop";
import {NO_PARENT_ROW} from "../tree/treeRows";
import type {TreeRow} from "../tree/treeRows";
import {UiDragDrop} from "../input/uiDragDrop";
import type {UiDropValidator} from "../input/uiDropValidators";
import {UiListSelection} from "./uiListSelection";
import {NO_ROW_INDEX} from "./uiRowIndex";
import {treeKeysAt, treeRowAt} from "./uiTreeNodes";
import {UiTreeSources} from "./uiTreeSources";
import {UiTreeView} from "./uiTreeView";
import type {UiTreeKey} from "./uiTreeView";
import {NO_DRAGGED_TREE_KEYS, NO_MOVED_TREE_KEYS, UiTreeViewState} from "./uiTreeViewState";

const ACCEPTED = true;

function parentKeyOf(rows: readonly TreeRow<UiTreeKey>[], row: TreeRow<UiTreeKey>): UiTreeKey | null {
    return row.parentRow === NO_PARENT_ROW ? null : rows[row.parentRow].key;
}

function shownParentLookup(state: Readonly<UiTreeViewState>): ParentLookup<UiTreeKey> {
    const rows = state.rows;
    return key => {
        const index = state.rowOfKey.get(key);
        return index === undefined ? undefined : parentKeyOf(rows, rows[index]);
    };
}

function viewStateOf(world: World, view: Entity): UiTreeViewState | undefined {
    const entityManager = world.entityManager;
    if (!entityManager.exists(view) || !entityManager.hasComponent(view, UiTreeView)) return undefined;
    return entityManager.getComponent<UiTreeViewState>(view, UiTreeViewState);
}

export function draggedTreeKeys(world: World, view: Entity): readonly UiTreeKey[] {
    if (world.resources.tryGet(UiDragDrop)?.source !== view) return NO_DRAGGED_TREE_KEYS;
    return viewStateOf(world, view)?.draggedKeys ?? NO_DRAGGED_TREE_KEYS;
}

export function movedTreeKeys(world: World, view: Entity): readonly UiTreeKey[] {
    return viewStateOf(world, view)?.movedKeys ?? NO_MOVED_TREE_KEYS;
}

export function treeDropTargetOf(world: World, view: Entity, index: number, zone: UiDropZone): DropTarget<UiTreeKey> | undefined {
    if (index === NO_ROW_INDEX) return UNPARENT_TARGET;
    const state = viewStateOf(world, view);
    const source = world.resources.tryGet(UiTreeSources)?.sourceFor(view);
    const row = treeRowAt(world, view, index);
    if (state === undefined || source === undefined || row === undefined) return undefined;
    const parent = parentKeyOf(state.rows, row);
    const siblings = parent === null ? source.rootsOf(view) : source.childrenOf(view, parent);
    const lists: ReadonlySiblingLists<UiTreeKey> = new Map<SiblingKey<UiTreeKey>, readonly UiTreeKey[]>([[parent, siblings], [row.key, source.childrenOf(view, row.key)]]);
    const dropRow: DropRow<UiTreeKey> = {entity: row.key, parent, expandedWithChildren: row.expanded && row.hasChildren};
    return dropTargetFor(dropRow, zone, lists);
}

export function allowsTreeDrop(world: World, view: Entity, keys: readonly UiTreeKey[], index: number, zone: UiDropZone): boolean {
    const state = viewStateOf(world, view);
    const dropTarget = treeDropTargetOf(world, view, index, zone);
    return state !== undefined && dropTarget !== undefined && isDropAllowed(dropTarget, new Set(keys), shownParentLookup(state));
}

export class UiTreeDropValidator implements UiDropValidator {
    public constructor(private readonly _world: World) {
    }

    public dragStarted(session: Readonly<UiDragDrop>): void {
        const view = session.source;
        const state = viewStateOf(this._world, view);
        const selection = state === undefined ? undefined : this._world.entityManager.getComponent<UiListSelection>(view, UiListSelection);
        if (state === undefined || selection === undefined) return;
        const pressed = treeRowAt(this._world, view, session.sourceIndex);
        state.draggedKeys = pressed === undefined || selection.isSelected(session.sourceIndex) ? treeKeysAt(state.rows, selection.selected) : [pressed.key];
    }

    public acceptsDrop(target: Entity, index: number, zone: UiDropZone, session: Readonly<UiDragDrop>): boolean {
        const state = target === session.source ? viewStateOf(this._world, target) : undefined;
        if (state === undefined) return ACCEPTED;
        return allowsTreeDrop(this._world, target, state.draggedKeys, index, zone);
    }
}
