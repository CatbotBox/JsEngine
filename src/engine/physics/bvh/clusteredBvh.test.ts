import {describe, expect, test} from "../../testing/harness";
import {AABB_STRIDE} from "../../datatypes/aabb";
import {Mulberry32Random} from "../../math/randomSource";
import {writeAabb} from "../shapes/aabb";
import {ClusteredBvh} from "./clusteredBvh";

const ITEMS = 400, SEED = 1127, FIELD_UNITS = 60, MAX_HALF_UNITS = 2;
const LOOSEST_BUILT_AREA = 385_000, LOOSEST_GROWN_AREA = 463_000;

function scatteredBoxes(): Float64Array {
    const bounds = new Float64Array(ITEMS * AABB_STRIDE), random = new Mulberry32Random(SEED), place = () => (random.next() - 0.5) * FIELD_UNITS;
    for (let item = 0; item < ITEMS; item++) {
        const x = place(), y = place(), z = place(), half = random.next() * MAX_HALF_UNITS;
        writeAabb(bounds, item * AABB_STRIDE, x - half, y - half, z - half, x + half, y + half, z + half);
    }
    return bounds;
}

function builtOver(bounds: Float64Array, items: number): ClusteredBvh {
    const bvh = new ClusteredBvh();
    bvh.rebuild(bounds, Int32Array.from({length: items}, (_, item) => item), items);
    return bvh;
}

function areaOf({nodes, rootNode}: ClusteredBvh): number {
    const areaUnder = (node: number): number => nodes.isLeaf(node) ? 0 : nodes.area[node] + areaUnder(nodes.left[node]) + areaUnder(nodes.right[node]);
    return areaUnder(rootNode);
}

describe("ClusteredBvh", () => {
    test("a built tree, and one grown by inserts, bound their boxes tightly", () => {
        const bounds = scatteredBoxes(), grown = builtOver(bounds, 1);
        for (let item = 1; item < ITEMS; item++) grown.insert(item, bounds);
        expect(areaOf(builtOver(bounds, ITEMS))).toBeLessThan(LOOSEST_BUILT_AREA);
        expect(areaOf(grown)).toBeLessThan(LOOSEST_GROWN_AREA);
    });

    test("inserting an item already in the tree moves it", () => {
        const bounds = scatteredBoxes(), bvh = builtOver(bounds, ITEMS);
        writeAabb(bounds, 0, FIELD_UNITS, 0, 0, FIELD_UNITS + 1, 1, 1);
        bvh.insert(0, bounds);
        expect([bvh.leaves, bvh.candidatesInAabb(FIELD_UNITS, 0, 0, FIELD_UNITS, 0, 0), bvh.candidates[0]]).toEqual([ITEMS, 1, 0]);
    });
});
