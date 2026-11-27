import {describe, expect, test} from "../../testing/harness";
import {AABB_STRIDE} from "../../datatypes/aabb";
import {MAT4_FLOATS} from "../../math/mat4Layout";
import {LocalToWorld} from "../../translation/localToWorld";
import {BOX_STRIDE, boxBounds, writeAlignedBox} from "./box";

const START = 0;
const TURN_45_QZ = Math.sin(Math.PI / 8), TURN_45_QW = Math.cos(Math.PI / 8);
const CLOSE_DIGITS = 5;

function matrixOf(x: number, y: number, z: number, qz: number, qw: number, sx: number, sy: number, sz: number): Float32Array {
    const matrix = new Float32Array(MAT4_FLOATS);
    LocalToWorld.fromTRSAt(matrix, START, x, y, z, 0, 0, qz, qw, sx, sy, sz);
    return matrix;
}

function expectClose(actual: Float64Array, expected: number[]): void {
    expect(actual.length).toBe(expected.length);
    expected.forEach((value, i) => expect(actual[i]).toBeCloseTo(value, CLOSE_DIGITS));
}

describe("writeAlignedBox", () => {
    test("writes the centre, the world axes and the half extents", () => {
        const box = new Float64Array(BOX_STRIDE);
        writeAlignedBox(box, START, 1, 2, 3, 4, 5, 6);
        expect(Array.from(box)).toEqual([1, 2, 3, 1, 0, 0, 0, 1, 0, 0, 0, 1, 4, 5, 6]);
    });
});

describe("boxBounds", () => {
    test("an unrotated box spans its centre plus and minus its scaled half extents", () => {
        const bounds = new Float64Array(AABB_STRIDE);
        boxBounds(matrixOf(10, 0, -5, 0, 1, 2, 1, 1), START, 1, 2, 3, bounds, START);
        expectClose(bounds, [8, -2, -8, 12, 2, -2]);
    });

    test("a box turned 45 degrees about z grows to its rotated corners", () => {
        const bounds = new Float64Array(AABB_STRIDE);
        boxBounds(matrixOf(0, 0, 0, TURN_45_QZ, TURN_45_QW, 1, 1, 1), START, 1, 1, 1, bounds, START);
        expectClose(bounds, [-Math.SQRT2, -Math.SQRT2, -1, Math.SQRT2, Math.SQRT2, 1]);
    });
});
