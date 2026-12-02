import {NO_PARENT} from "./bvhNodes";
import type {BvhNodes} from "./bvhNodes";
import {NO_ROOT} from "./plocBuilder";
import {bestSiblingFor} from "./siblingSearch";

export function insertLeaf(nodes: BvhNodes, root: number, leaf: number): number {
    if (root === NO_ROOT) return leaf;
    const sibling = bestSiblingFor(nodes, root, leaf), above = nodes.parent[sibling];
    const parent = nodes.addParent(sibling, leaf);
    if (above === NO_PARENT) return parent;
    nodes.replaceChild(above, sibling, parent);
    nodes.refitUpFrom(above);
    return root;
}

export function removeLeaf(nodes: BvhNodes, root: number, leaf: number): number {
    const parent = nodes.parent[leaf];
    nodes.free(leaf);
    if (parent === NO_PARENT) return NO_ROOT;
    const sibling = nodes.left[parent] === leaf ? nodes.right[parent] : nodes.left[parent], above = nodes.parent[parent];
    nodes.free(parent);
    nodes.parent[sibling] = above;
    if (above === NO_PARENT) return sibling;
    nodes.replaceChild(above, parent, sibling);
    nodes.refitUpFrom(above);
    return root;
}
