import {describe, expect, test} from "../../testing/harness";
import {MAT4_ELEMENT, MAT4_FLOATS} from "../../math/mat4Layout";
import {asFloat32Array} from "../../math/types/vec";
import {LocalToWorld} from "../../translation/localToWorld";
import {AXIS_X, AXIS_Y, AXIS_Z, BOX_AXIS_0, BOX_AXIS_1, BOX_AXIS_2, BOX_HALF_0, BOX_HALF_1, BOX_HALF_2, BOX_STRIDE} from "./box";
import {writeBoxFromMatrix} from "./boxFromMatrix";

const START = 0;
const QUARTER_TURN_Q = Math.SQRT1_2;
const CLOSE_DIGITS = 5;
const AXES = [BOX_AXIS_0, BOX_AXIS_1, BOX_AXIS_2];

function dot(box: Float64Array, a: number, b: number): number {
    return box[a + AXIS_X] * box[b + AXIS_X] + box[a + AXIS_Y] * box[b + AXIS_Y] + box[a + AXIS_Z] * box[b + AXIS_Z];
}

function expectOrthonormal(box: Float64Array): void {
    for (const a of AXES) {
        for (const b of AXES) expect(dot(box, a, b)).toBeCloseTo(a === b ? 1 : 0, CLOSE_DIGITS);
    }
}

function boxOf(matrix: Float32Array, halfX: number, halfY: number, halfZ: number): Float64Array {
    const box = new Float64Array(BOX_STRIDE);
    writeBoxFromMatrix(matrix, START, halfX, halfY, halfZ, box, START);
    return box;
}

describe("writeBoxFromMatrix", () => {
    test("takes the centre, unit axes and scaled half extents of a rotated, scaled matrix", () => {
        const matrix = new Float32Array(MAT4_FLOATS);
        LocalToWorld.fromTRSAt(matrix, START, 1, 2, 3, 0, 0, QUARTER_TURN_Q, QUARTER_TURN_Q, 2, 3, 4);
        const box = boxOf(matrix, 1, 1, 0.5);
        expect(Array.from(box.subarray(0, BOX_AXIS_0))).toEqual([1, 2, 3]);
        expectOrthonormal(box);
        expect(box[BOX_AXIS_0 + AXIS_Y]).toBeCloseTo(1, CLOSE_DIGITS);
        expect(box[BOX_AXIS_1 + AXIS_X]).toBeCloseTo(-1, CLOSE_DIGITS);
        expect(box[BOX_HALF_0]).toBeCloseTo(2, CLOSE_DIGITS);
        expect(box[BOX_HALF_1]).toBeCloseTo(3, CLOSE_DIGITS);
        expect(box[BOX_HALF_2]).toBeCloseTo(2, CLOSE_DIGITS);
    });

    test("drops shear: the axes stay orthonormal, the first along the first column", () => {
        const matrix = asFloat32Array(LocalToWorld.identity());
        matrix[MAT4_ELEMENT.m01] = 1;
        const box = boxOf(matrix, 1, 1, 1);
        expectOrthonormal(box);
        expect(Array.from(box.subarray(BOX_AXIS_0, BOX_AXIS_1))).toEqual([1, 0, 0]);
        expect(box[BOX_HALF_1]).toBeCloseTo(Math.SQRT2, CLOSE_DIGITS);
    });

    test("a zero scale still yields orthonormal axes and a flat box", () => {
        const matrix = new Float32Array(MAT4_FLOATS);
        LocalToWorld.fromTRSAt(matrix, START, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1);
        const box = boxOf(matrix, 1, 1, 1);
        expectOrthonormal(box);
        expect([box[BOX_HALF_0], box[BOX_HALF_1], box[BOX_HALF_2]]).toEqual([0, 0, 1]);
    });
});
