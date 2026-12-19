import type {Entity, World} from "../../core";
import type {TreeRow} from "../tree/treeRows";
import {isRowIndex, NO_ROW_INDEX} from "./uiRowIndex";
import {UiTreeSources} from "./uiTreeSources";
import type {UiTreeSource} from "./uiTreeSources";
import {isTreeSearching, UiTreeView} from "./uiTreeView";
import type {UiTreeKey} from "./uiTreeView";
import {UiTreeViewState} from "./uiTreeViewState";

const NO_ANCESTOR = -1;

interface PathStep {
    readonly key: UiTreeKey;
    readonly parentStep: number;
}

function stateOf(world: World, view: Entity): UiTreeViewState | undefined {
    return world.entityManager.getComponent<UiTreeViewState>(view, UiTreeViewState);
}

function ancestorsOf(source: UiTreeSource, view: Entity, key: UiTreeKey): UiTreeKey[] | undefined {
    const steps: PathStep[] = [];
    const pending: PathStep[] = [];
    const visited = new Set<UiTreeKey>();
    const roots = source.rootsOf(view);
    for (let i = roots.length - 1; i >= 0; i--) pending.push({key: roots[i], parentStep: NO_ANCESTOR});
    while (pending.length > 0) {
        const step = pending.pop()!;
        if (visited.has(step.key)) continue;
        visited.add(step.key);
        if (step.key === key) {
            const ancestors: UiTreeKey[] = [];
            for (let at = step.parentStep; at !== NO_ANCESTOR; at = steps[at].parentStep) ancestors.push(steps[at].key);
            return ancestors;
        }
        const index = steps.length;
        steps.push(step);
        const children = source.childrenOf(view, step.key);
        for (let i = children.length - 1; i >= 0; i--) pending.push({key: children[i], parentStep: index});
    }
    return undefined;
}

export function treeKeysAt(rows: readonly TreeRow<UiTreeKey>[], indices: readonly number[]): UiTreeKey[] {
    const keys: UiTreeKey[] = [];
    for (let i = 0; i < indices.length; i++) {
        if (isRowIndex(indices[i], rows.length)) keys.push(rows[indices[i]].key);
    }
    return keys;
}

export function treeRowAt(world: World, view: Entity, index: number): TreeRow<UiTreeKey> | undefined {
    const rows = stateOf(world, view)?.rows;
    return rows !== undefined && isRowIndex(index, rows.length) ? rows[index] : undefined;
}

export function treeRowIndexOf(world: World, view: Entity, key: UiTreeKey): number {
    return stateOf(world, view)?.rowOfKey.get(key) ?? NO_ROW_INDEX;
}

export function setTreeNodesExpanded(world: World, view: Entity, keys: readonly UiTreeKey[], expanded: boolean): void {
    const state = stateOf(world, view);
    const component = world.entityManager.getComponent<UiTreeView>(view, UiTreeView);
    if (state === undefined || component === undefined) return;
    if (isTreeSearching(component)) {
        state.setSearchResultsExpanded(keys, expanded);
        return;
    }
    const toggles = expanded === component.startCollapsed;
    let toggled: Set<UiTreeKey> | undefined;
    for (const key of keys) {
        if (state.toggled.has(key) === toggles) continue;
        toggled ??= new Set(state.toggled);
        if (toggles) toggled.add(key);
        else toggled.delete(key);
    }
    if (toggled !== undefined) state.toggled = toggled;
}

export function setTreeNodeExpanded(world: World, view: Entity, key: UiTreeKey, expanded: boolean): void {
    setTreeNodesExpanded(world, view, [key], expanded);
}

export function revealTreeNode(world: World, view: Entity, key: UiTreeKey): void {
    const state = stateOf(world, view);
    const source = world.resources.tryGet(UiTreeSources)?.sourceFor(view);
    if (state === undefined || source === undefined) return;
    const ancestors = ancestorsOf(source, view, key);
    if (ancestors === undefined) return;
    setTreeNodesExpanded(world, view, ancestors, true);
    state.revealKey = key;
}
