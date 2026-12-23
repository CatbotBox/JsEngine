import {describe, expect, test} from "../testing/harness";
import {AABB_STRIDE} from "../datatypes/aabb";
import {MAT4_ELEMENT, MAT4_FLOATS} from "../math/mat4Layout";
import {asFloat32Array} from "../math/types/vec";
import {LocalToWorld} from "../translation/localToWorld";
import {BOX_AXIS_0, BOX_AXIS_1} from "./shapes/box";
import {SHAPE_AABB, SHAPE_BOX, SHAPE_SPHERE, ShapeRecords} from "./shapeRecords";

const START = 0;
const QUARTER_TURN_Q = Math.SQRT1_2;
const CLOSE_DIGITS = 5;
const ONE_RECORD = 1;
const FIRST = 0;

function turnedScaledMatrix(sx: number, sy: number, sz: number): Float32Array {
    const matrix = new Float32Array(MAT4_FLOATS);
    LocalToWorld.fromTRSAt(matrix, START, 10, 0, 0, 0, 0, QUARTER_TURN_Q, QUARTER_TURN_Q, sx, sy, sz);
    return matrix;
}

function boundsOf(records: ShapeRecords, index: number): number[] {
    return Array.from(records.bounds.subarray(index * AABB_STRIDE, (index + 1) * AABB_STRIDE)).map(v => Number(v.toFixed(CLOSE_DIGITS)) || 0);
}

describe("ShapeRecords", () => {
    test("a sphere scales its radius by the longest matrix axis, a mirrored one by its size", () => {
        for (const [sx, sy, sz] of [[-3, 1, 2], [1, -3, 2], [1, 2, -3]]) {
            const records = new ShapeRecords(ONE_RECORD);
            records.setSphereFromMatrix(FIRST, turnedScaledMatrix(sx, sy, sz), START, 0.5);
            expect(records.kind[FIRST]).toBe(SHAPE_SPHERE);
            expect(records.radius[FIRST]).toBeCloseTo(1.5, CLOSE_DIGITS);
            expect(boundsOf(records, FIRST)).toEqual([8.5, -1.5, -1.5, 11.5, 1.5, 1.5]);
        }
    });

    test("an AABB scales its half extents by each axis length and ignores the rotation", () => {
        const records = new ShapeRecords(ONE_RECORD);
        records.setAabbFromMatrix(FIRST, turnedScaledMatrix(2, 1, 1), START, 1, 3, 1);
        expect(records.kind[FIRST]).toBe(SHAPE_AABB);
        expect(boundsOf(records, FIRST)).toEqual([8, -3, -1, 12, 3, 1]);
        expect(Array.from(records.boxes.subarray(BOX_AXIS_0, BOX_AXIS_1))).toEqual([1, 0, 0]);
    });

    test("a box turns with the matrix and bounds its rotated extents", () => {
        const records = new ShapeRecords(ONE_RECORD);
        records.setBoxFromMatrix(FIRST, turnedScaledMatrix(2, 1, 1), START, 1, 3, 1);
        expect(records.kind[FIRST]).toBe(SHAPE_BOX);
        expect(boundsOf(records, FIRST)).toEqual([7, -2, -1, 13, 2, 1]);
    });

    test("a sheared box is bounded by the box it is tested as, not by the slanted shape", () => {
        const records = new ShapeRecords(ONE_RECORD), matrix = asFloat32Array(LocalToWorld.identity());
        matrix[MAT4_ELEMENT.m01] = 1;
        records.setBoxFromMatrix(FIRST, matrix, START, 1, 1, 1);
        expect(boundsOf(records, FIRST)).toEqual([-1, -1, -1, 1, 1, 1]);
    });

});
