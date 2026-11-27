import {describe, expect, test} from "../../testing/harness";
import {AABB_STRIDE} from "../../datatypes/aabb";
import {writeAabb, writeEmptyAabb} from "../shapes/aabb";
import {BvhNodes, NO_CHILD, NO_PARENT} from "./bvhNodes";

const ITEMS = 3;
const CAPACITY = 2 * ITEMS;
const UNIT_CUBE_AREA = 6;
const LEAVES_OF_TWO = 2, NODES_OF_TWO = 3;
const SMALL_CAPACITY = 1;
const MANY_LEAVES = 3000;
const CENTRE_GAP = 2;

function itemBoxes(): Float64Array {
    const bounds = new Float64Array(ITEMS * AABB_STRIDE);
    writeAabb(bounds, 0, 0, 0, 0, 1, 1, 1);
    writeAabb(bounds, AABB_STRIDE, 2, 0, 0, 3, 1, 1);
    writeAabb(bounds, 2 * AABB_STRIDE, 10, 0, 0, 11, 1, 1);
    return bounds;
}

function boundsOf(nodes: BvhNodes, node: number): number[] {
    return Array.from(nodes.bounds.subarray(node * AABB_STRIDE, (node + 1) * AABB_STRIDE));
}

describe("BvhNodes", () => {
    test("a leaf copies its item's box and a parent bounds both children", () => {
        const nodes = new BvhNodes(), items = itemBoxes();
        nodes.reset(CAPACITY);
        const a = nodes.addLeaf(0, items), b = nodes.addLeaf(1, items);
        const parent = nodes.addParent(a, b);
        expect(nodes.isLeaf(a)).toBe(true);
        expect(nodes.isLeaf(parent)).toBe(false);
        expect(nodes.item[parent]).toBe(NO_CHILD);
        expect(boundsOf(nodes, parent)).toEqual([0, 0, 0, 3, 1, 1]);
        expect(nodes.area[a]).toBe(UNIT_CUBE_AREA);
    });

    test("a parent links its children to itself and remembers its area at creation", () => {
        const nodes = new BvhNodes(), items = itemBoxes();
        nodes.reset(CAPACITY);
        const a = nodes.addLeaf(0, items), b = nodes.addLeaf(1, items), parent = nodes.addParent(a, b);
        expect([nodes.parent[a], nodes.parent[b], nodes.parent[parent]]).toEqual([parent, parent, NO_PARENT]);
        expect(nodes.builtArea[parent]).toBe(nodes.area[parent]);
        expect(nodes.unionArea(a, b)).toBe(nodes.area[parent]);
        expect(nodes.centreDistanceSquared(a, b)).toBe(CENTRE_GAP * CENTRE_GAP);
    });

    test("a refit through an order follows moved items and sums the internal surface area", () => {
        const nodes = new BvhNodes(), items = itemBoxes();
        nodes.reset(CAPACITY);
        const parent = nodes.addParent(nodes.addLeaf(0, items), nodes.addLeaf(1, items));
        const order = Int32Array.of(0, 1, parent);
        const builtArea = nodes.builtArea[parent];
        writeAabb(items, AABB_STRIDE, 5, 0, 0, 6, 1, 1);
        const refitted = nodes.refittedInternalArea(items, order, LEAVES_OF_TWO, NODES_OF_TWO);
        expect(boundsOf(nodes, parent)).toEqual([0, 0, 0, 6, 1, 1]);
        expect(refitted).toBeGreaterThan(builtArea);
        expect(nodes.area[parent]).toBe(refitted);
        expect(nodes.builtArea[parent]).toBe(builtArea);
    });

    test("an emptied item leaves its sibling's box and adds no area", () => {
        const nodes = new BvhNodes(), items = itemBoxes();
        nodes.reset(CAPACITY);
        const parent = nodes.addParent(nodes.addLeaf(0, items), nodes.addLeaf(2, items));
        const order = Int32Array.of(0, 1, parent);
        writeEmptyAabb(items, 2 * AABB_STRIDE);
        nodes.refittedInternalArea(items, order, LEAVES_OF_TWO, NODES_OF_TWO);
        expect(boundsOf(nodes, parent)).toEqual([0, 0, 0, 1, 1, 1]);
        writeEmptyAabb(items, 0);
        expect(nodes.refittedInternalArea(items, order, LEAVES_OF_TWO, NODES_OF_TWO)).toBe(0);
    });

    test("freed nodes are handed out again, last freed first, before the node count grows", () => {
        const nodes = new BvhNodes(), items = itemBoxes();
        nodes.reset(CAPACITY);
        const a = nodes.addLeaf(0, items), b = nodes.addLeaf(1, items);
        nodes.addLeaf(2, items);
        nodes.free(a);
        nodes.free(b);
        expect(nodes.liveCount).toBe(1);
        expect(nodes.addLeaf(0, items)).toBe(b);
        expect(nodes.addLeaf(1, items)).toBe(a);
        expect(nodes.addLeaf(2, items)).toBe(ITEMS);
        expect(nodes.count).toBe(ITEMS + 1);
    });

    test("a replaced child points back at its new parent and the refit climbs to the root", () => {
        const nodes = new BvhNodes(), items = itemBoxes();
        nodes.reset(CAPACITY);
        const a = nodes.addLeaf(0, items), b = nodes.addLeaf(1, items), far = nodes.addLeaf(2, items);
        const inner = nodes.addParent(a, b), root = nodes.addParent(inner, far);
        nodes.replaceChild(inner, b, far);
        nodes.replaceChild(root, far, b);
        expect([nodes.left[inner], nodes.right[inner], nodes.parent[far]]).toEqual([a, far, inner]);
        expect([nodes.right[root], nodes.parent[b]]).toEqual([b, root]);
        nodes.refitUpFrom(inner);
        expect(boundsOf(nodes, inner)).toEqual([0, 0, 0, 11, 1, 1]);
        expect(boundsOf(nodes, root)).toEqual([0, 0, 0, 11, 1, 1]);
    });

    test("adding past the reserved capacity grows every array and keeps what is there", () => {
        const nodes = new BvhNodes(), bounds = new Float64Array(MANY_LEAVES * AABB_STRIDE);
        for (let i = 0; i < MANY_LEAVES; i++) writeAabb(bounds, i * AABB_STRIDE, i, 0, 0, i + 1, 1, 1);
        nodes.reset(SMALL_CAPACITY);
        let root = nodes.addLeaf(0, bounds);
        for (let i = 1; i < MANY_LEAVES; i++) root = nodes.addParent(root, nodes.addLeaf(i, bounds));
        expect(nodes.count).toBe(MANY_LEAVES * 2 - 1);
        expect(boundsOf(nodes, 0)).toEqual([0, 0, 0, 1, 1, 1]);
        expect(boundsOf(nodes, root)).toEqual([0, 0, 0, MANY_LEAVES, 1, 1]);
        expect(nodes.item[nodes.right[root]]).toBe(MANY_LEAVES - 1);
    });
});
