import {describe, expect, test} from "../../testing/harness";
import {AABB_STRIDE} from "../../datatypes/aabb";
import {writeAabb, writeEmptyAabb} from "../shapes/aabb";
import {BvhNodes, NO_CHILD} from "./bvhNodes";

const ITEMS = 3;
const CAPACITY = 2 * ITEMS;
const UNIT_CUBE_AREA = 6;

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

    test("a refit follows moved items and sums the internal surface area", () => {
        const nodes = new BvhNodes(), items = itemBoxes();
        nodes.reset(CAPACITY);
        const parent = nodes.addParent(nodes.addLeaf(0, items), nodes.addLeaf(1, items));
        const builtArea = nodes.internalArea(2);
        writeAabb(items, AABB_STRIDE, 5, 0, 0, 6, 1, 1);
        const refitted = nodes.refittedInternalArea(items, 2);
        expect(boundsOf(nodes, parent)).toEqual([0, 0, 0, 6, 1, 1]);
        expect(refitted).toBeGreaterThan(builtArea);
        expect(nodes.internalArea(2)).toBe(refitted);
    });

    test("an emptied item leaves its sibling's box and adds no area", () => {
        const nodes = new BvhNodes(), items = itemBoxes();
        nodes.reset(CAPACITY);
        const parent = nodes.addParent(nodes.addLeaf(0, items), nodes.addLeaf(2, items));
        writeEmptyAabb(items, 2 * AABB_STRIDE);
        nodes.refittedInternalArea(items, 2);
        expect(boundsOf(nodes, parent)).toEqual([0, 0, 0, 1, 1, 1]);
        writeEmptyAabb(items, 0);
        expect(nodes.refittedInternalArea(items, 2)).toBe(0);
    });
});
