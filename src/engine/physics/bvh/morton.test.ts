import {describe, expect, test} from "../../testing/harness";
import {AABB_STRIDE} from "../../datatypes/aabb";
import {writeAabb} from "../shapes/aabb";
import {writeMortonCodes} from "./morton";

const POINTS: readonly number[][] = [[0, 0, 0], [10, 10, 10], [0, 10, 0], [10, 0, 0]];
const HIGHEST_CODE = (1 << 30) - 1;

function pointBoxes(): Float64Array {
    const bounds = new Float64Array(POINTS.length * AABB_STRIDE);
    POINTS.forEach(([x, y, z], i) => writeAabb(bounds, i * AABB_STRIDE, x, y, z, x, y, z));
    return bounds;
}

describe("writeMortonCodes", () => {
    test("codes the box centres over their own extent, corners at the ends of the curve", () => {
        const items = Int32Array.from(POINTS.keys()), codes = new Uint32Array(POINTS.length), sortedItems = new Int32Array(POINTS.length);
        writeMortonCodes(pointBoxes(), items, POINTS.length, codes, sortedItems);
        expect(codes[0]).toBe(0);
        expect(codes[1]).toBe(HIGHEST_CODE);
        expect(codes[3]).toBeGreaterThan(codes[2]);
        expect(Array.from(sortedItems)).toEqual([0, 1, 2, 3]);
    });

    test("codes only the listed items, in list order", () => {
        const items = Int32Array.of(3, 0), codes = new Uint32Array(2), sortedItems = new Int32Array(2);
        writeMortonCodes(pointBoxes(), items, items.length, codes, sortedItems);
        expect(Array.from(sortedItems)).toEqual([3, 0]);
        expect(codes[1]).toBe(0);
    });
});
