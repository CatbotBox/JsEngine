import {describe, expect, test} from "../../testing/harness";
import {AABB_MAX_Z, AABB_MIN_Z, AABB_STRIDE} from "../../datatypes/aabb";
import {MAT4_FLOATS} from "../../math/mat4Layout";
import {LocalToWorld} from "../../translation/localToWorld";
import {ShapeRecords} from "../shapeRecords";
import {BOX_AXIS_0, BOX_CENTRE_X, BOX_CENTRE_Y, BOX_CENTRE_Z, BOX_STRIDE} from "./box";
import {dropZ} from "./dropZ";
import {HALF} from "../../math/units";

const TWO_RECORDS = 2;
const FIRST = 0, SECOND = 1;
const START = 0;
const CLOSE_DIGITS = 9;
const EIGHTH_TURN_ABOUT_X = [Math.sin(Math.PI / 8), 0, 0, Math.cos(Math.PI / 8)];

function boundsOf(records: ShapeRecords, index: number): number[] {
    return Array.from(records.bounds.subarray(index * AABB_STRIDE, (index + 1) * AABB_STRIDE));
}

function centreOf(records: ShapeRecords, index: number): number[] {
    const o = index * BOX_STRIDE;
    return [records.boxes[o + BOX_CENTRE_X], records.boxes[o + BOX_CENTRE_Y], records.boxes[o + BOX_CENTRE_Z]];
}

function depthOf(records: ShapeRecords, index: number): number {
    const o = index * AABB_STRIDE;
    return records.bounds[o + AABB_MAX_Z] - records.bounds[o + AABB_MIN_Z];
}

describe("dropZ", () => {
    test("a sphere moves to z 0 keeping its x, y and radius", () => {
        const records = new ShapeRecords(TWO_RECORDS);
        records.setSphere(FIRST, 1, 2, 3, 1);
        dropZ(records, FIRST);
        expect(centreOf(records, FIRST)).toEqual([1, 2, 0]);
        expect(records.radius[FIRST]).toBe(1);
        expect(boundsOf(records, FIRST)).toEqual([0, 1, -1, 2, 3, 1]);
    });

    test("an AABB re-centres its z range on 0 and keeps its depth", () => {
        const records = new ShapeRecords(TWO_RECORDS);
        records.setAabb(FIRST, 0, 0, 10, 2, 2, 11);
        dropZ(records, FIRST);
        expect(boundsOf(records, FIRST)).toEqual([0, 0, -0.5, 2, 2, 0.5]);
        expect(centreOf(records, FIRST)).toEqual([1, 1, 0]);
    });

    test("a turned box keeps its axes and its depth", () => {
        const records = new ShapeRecords(TWO_RECORDS);
        const matrix = new Float32Array(MAT4_FLOATS);
        const [qx, qy, qz, qw] = EIGHTH_TURN_ABOUT_X;
        LocalToWorld.fromTRSAt(matrix, START, 4, 0, 5, qx, qy, qz, qw, 1, 1, 1);
        records.setBoxFromMatrix(SECOND, matrix, START, 1, 2, 1);
        const axes = Array.from(records.boxes.subarray(SECOND * BOX_STRIDE + BOX_AXIS_0, (SECOND + 1) * BOX_STRIDE));
        const depth = depthOf(records, SECOND);
        dropZ(records, SECOND);
        expect(centreOf(records, SECOND)).toEqual([4, 0, 0]);
        expect(Array.from(records.boxes.subarray(SECOND * BOX_STRIDE + BOX_AXIS_0, (SECOND + 1) * BOX_STRIDE))).toEqual(axes);
        expect(depthOf(records, SECOND)).toBeCloseTo(depth, CLOSE_DIGITS);
        expect(records.bounds[SECOND * AABB_STRIDE + AABB_MIN_Z]).toBeCloseTo(-depth * HALF, CLOSE_DIGITS);
    });

    test("only the named record moves", () => {
        const records = new ShapeRecords(TWO_RECORDS);
        records.setSphere(FIRST, 0, 0, 3, 1);
        records.setSphere(SECOND, 0, 0, 3, 1);
        dropZ(records, SECOND);
        expect(centreOf(records, FIRST)).toEqual([0, 0, 3]);
        expect(boundsOf(records, FIRST)).toEqual([-1, -1, 2, 1, 1, 4]);
    });
});
