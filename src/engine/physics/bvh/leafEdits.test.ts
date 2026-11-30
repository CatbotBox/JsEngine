import {describe, expect, test} from "../../testing/harness";
import {AABB_STRIDE} from "../../datatypes/aabb";
import {writeAabb} from "../shapes/aabb";
import {BvhNodes, NO_PARENT} from "./bvhNodes";
import {insertLeaf, removeLeaf} from "./leafEdits";
import {NO_ROOT} from "./plocBuilder";

const NODE_CAPACITY = 16;
const NODES_PER_LEAF = 2;
const FOUR_LEAVES = 4;

function boxesAlongX(xs: readonly number[]): Float64Array {
    const bounds = new Float64Array(xs.length * AABB_STRIDE);
    xs.forEach((x, i) => writeAabb(bounds, i * AABB_STRIDE, x, 0, 0, x + 1, 1, 1));
    return bounds;
}

function leafItemsUnder(nodes: BvhNodes, node: number): number[] {
    if (nodes.isLeaf(node)) return [nodes.item[node]];
    expect(nodes.parent[nodes.left[node]]).toBe(node);
    expect(nodes.parent[nodes.right[node]]).toBe(node);
    return [...leafItemsUnder(nodes, nodes.left[node]), ...leafItemsUnder(nodes, nodes.right[node])];
}

function boundsOf(nodes: BvhNodes, node: number): number[] {
    return Array.from(nodes.bounds.subarray(node * AABB_STRIDE, (node + 1) * AABB_STRIDE));
}

describe("leaf edits", () => {
    test("the first leaf becomes the root and removing it empties the tree", () => {
        const nodes = new BvhNodes(), bounds = boxesAlongX([0]);
        nodes.reset(NODE_CAPACITY);
        const leaf = nodes.addLeaf(0, bounds);
        expect(insertLeaf(nodes, NO_ROOT, leaf)).toBe(leaf);
        expect(removeLeaf(nodes, leaf, leaf)).toBe(NO_ROOT);
        expect(nodes.liveCount).toBe(0);
    });

    test("inserted leaves keep parent links and every ancestor bounds what is under it", () => {
        const xs = [0, 2, 10, 12, 3, 30], nodes = new BvhNodes(), bounds = boxesAlongX(xs);
        nodes.reset(NODE_CAPACITY);
        let root = NO_ROOT;
        for (let item = 0; item < xs.length; item++) root = insertLeaf(nodes, root, nodes.addLeaf(item, bounds));
        expect(nodes.parent[root]).toBe(NO_PARENT);
        expect(leafItemsUnder(nodes, root).sort((a, b) => a - b)).toEqual(Array.from(xs.keys()));
        expect(boundsOf(nodes, root)).toEqual([0, 0, 0, 31, 1, 1]);
        expect(nodes.liveCount).toBe(xs.length * NODES_PER_LEAF - 1);
    });

    test("a removed leaf's sibling takes its parent's place and both nodes are reused", () => {
        const nodes = new BvhNodes(), bounds = boxesAlongX([0, 2, 10, 12]);
        nodes.reset(NODE_CAPACITY);
        const leaves = Array.from({length: FOUR_LEAVES}, (_, item) => nodes.addLeaf(item, bounds));
        const left = nodes.addParent(leaves[0], leaves[1]), right = nodes.addParent(leaves[2], leaves[3]);
        const root = nodes.addParent(left, right);
        expect(removeLeaf(nodes, root, leaves[3])).toBe(root);
        expect(nodes.right[root]).toBe(leaves[2]);
        expect(nodes.parent[leaves[2]]).toBe(root);
        expect(boundsOf(nodes, root)).toEqual([0, 0, 0, 11, 1, 1]);
        expect(nodes.liveCount).toBe((FOUR_LEAVES - 1) * NODES_PER_LEAF - 1);
        expect(nodes.addLeaf(3, bounds)).toBe(right);
        expect(nodes.addLeaf(3, bounds)).toBe(leaves[3]);
    });

    test("removing a child of the root makes its sibling the root", () => {
        const nodes = new BvhNodes(), bounds = boxesAlongX([0, 2]);
        nodes.reset(NODE_CAPACITY);
        const a = nodes.addLeaf(0, bounds), b = nodes.addLeaf(1, bounds), root = nodes.addParent(a, b);
        expect(removeLeaf(nodes, root, a)).toBe(b);
        expect(nodes.parent[b]).toBe(NO_PARENT);
    });
});
