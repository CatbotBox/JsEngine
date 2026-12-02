import {NULL_ENTITY} from "../../core";
import type {Entity} from "../../core";
import {NO_PARENT_INDEX, NOT_IN_TREE} from "../node/uiTreeIndex";
import type {UiTreeIndex} from "../node/uiTreeIndex";

export const FIRST_ROOT_SLOT = 0;

export function rootSlotOf(tree: UiTreeIndex, node: number): number {
    const parentIndex = tree.parentIndex;
    let root = node;
    while (parentIndex[root] !== NO_PARENT_INDEX) root = parentIndex[root];
    return tree.roots.indexOf(root);
}

export function lowestInputRootSlot(tree: UiTreeIndex, trap: Entity): number {
    if (trap === NULL_ENTITY) return FIRST_ROOT_SLOT;
    const node = tree.indexOf(trap);
    return node === NOT_IN_TREE ? tree.roots.length : rootSlotOf(tree, node);
}

export function isBelowTrap(tree: UiTreeIndex, node: number, trap: Entity): boolean {
    return trap !== NULL_ENTITY && rootSlotOf(tree, node) < lowestInputRootSlot(tree, trap);
}
