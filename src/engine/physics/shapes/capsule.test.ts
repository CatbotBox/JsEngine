import {describe, expect, test} from "../../testing/harness";
import {AABB_STRIDE} from "../../datatypes/aabb";
import {MAT4_ELEMENT, MAT4_FLOATS, MAT4_TRANSLATION_X, MAT4_TRANSLATION_Y, MAT4_TRANSLATION_Z} from "../../math/mat4Layout";
import {LocalToWorld} from "../../translation/localToWorld";
import {ShapeRecords} from "../shapeRecords";
import {AXIS_X, AXIS_Y, AXIS_Z, BOX_CENTRE_X, BOX_CENTRE_Y, BOX_CENTRE_Z, BOX_STRIDE} from "./box";
import {CAPSULE_AXIS, CAPSULE_HALF, dropCapsuleZ, setCapsule, setCapsuleFromMatrix, SHAPE_CAPSULE} from "./capsule";
import {dropZ} from "./dropZ";

const ONE = 1, FIRST = 0, START = 0;
const CLOSE_DIGITS = 6;
const RADIUS_UNITS = 0.5, HALF_HEIGHT_UNITS = 1.5;
const UNIT_SCALE = 1;
const NO_TURN = [0, 0, 0, 1];
const LOCAL_Y_TO_MINUS_X = [0.5, -0.5, 0.5, 0.5];
const LOCAL_Y_TO_Z = [0.5, 0.5, 0.5, 0.5];
const TILT_ABOUT_X_RADIANS = 0.6;

interface WorldCapsule {
    readonly low: number[];
    readonly high: number[];
    readonly radius: number;
    readonly bounds: number[];
}

function matrixOf(position: readonly number[], rotation: readonly number[], scale: readonly number[]): Float32Array {
    const matrix = new Float32Array(MAT4_FLOATS);
    LocalToWorld.fromTRSAt(matrix, START, position[0], position[1], position[2], rotation[0], rotation[1], rotation[2], rotation[3], scale[0], scale[1], scale[2]);
    return matrix;
}

function matrixFromColumns(x: readonly number[], y: readonly number[], z: readonly number[], translation: readonly number[]): Float32Array {
    const matrix = new Float32Array(MAT4_FLOATS);
    [MAT4_ELEMENT.m00, MAT4_ELEMENT.m10, MAT4_ELEMENT.m20].forEach((element, k) => matrix[element] = x[k]);
    [MAT4_ELEMENT.m01, MAT4_ELEMENT.m11, MAT4_ELEMENT.m21].forEach((element, k) => matrix[element] = y[k]);
    [MAT4_ELEMENT.m02, MAT4_ELEMENT.m12, MAT4_ELEMENT.m22].forEach((element, k) => matrix[element] = z[k]);
    matrix[MAT4_TRANSLATION_X] = translation[0];
    matrix[MAT4_TRANSLATION_Y] = translation[1];
    matrix[MAT4_TRANSLATION_Z] = translation[2];
    matrix[MAT4_ELEMENT.m33] = 1;
    return matrix;
}

function capsuleOf(records: ShapeRecords): WorldCapsule {
    const boxes = records.boxes, axis = CAPSULE_AXIS, half = boxes[CAPSULE_HALF];
    const centre = [boxes[BOX_CENTRE_X], boxes[BOX_CENTRE_Y], boxes[BOX_CENTRE_Z]];
    const direction = [boxes[axis + AXIS_X], boxes[axis + AXIS_Y], boxes[axis + AXIS_Z]];
    return {
        low: centre.map((value, k) => value - direction[k] * half),
        high: centre.map((value, k) => value + direction[k] * half),
        radius: records.radius[FIRST],
        bounds: Array.from(records.bounds.subarray(0, AABB_STRIDE)),
    };
}

function fromMatrix(matrix: Float32Array, radiusUnits: number = RADIUS_UNITS, halfHeightUnits: number = HALF_HEIGHT_UNITS): WorldCapsule {
    const records = new ShapeRecords(ONE);
    setCapsuleFromMatrix(records, FIRST, matrix, START, radiusUnits, halfHeightUnits);
    expect(records.kind[FIRST]).toBe(SHAPE_CAPSULE);
    return capsuleOf(records);
}

function expectClose(actual: readonly number[], expected: readonly number[]): void {
    expect(actual.length).toBe(expected.length);
    actual.forEach((value, k) => expect(value).toBeCloseTo(expected[k], CLOSE_DIGITS));
}

function expectSegment(capsule: WorldCapsule, a: readonly number[], b: readonly number[]): void {
    const forward = capsule.low.every((value, k) => Math.abs(value - a[k]) < 1e-5);
    expectClose(forward ? capsule.low : capsule.high, a);
    expectClose(forward ? capsule.high : capsule.low, b);
}

function segmentBounds(a: readonly number[], b: readonly number[], radius: number): number[] {
    return [...a.map((value, k) => Math.min(value, b[k]) - radius), ...a.map((value, k) => Math.max(value, b[k]) + radius)];
}

describe("setCapsuleFromMatrix", () => {
    test("an unturned capsule runs along local y, half its height either side of the translation, bounded by the segment widened by the radius", () => {
        const capsule = fromMatrix(matrixOf([1, 2, 3], NO_TURN, [UNIT_SCALE, UNIT_SCALE, UNIT_SCALE]));
        expectSegment(capsule, [1, 0.5, 3], [1, 3.5, 3]);
        expect(capsule.radius).toBe(RADIUS_UNITS);
        expectClose(capsule.bounds, [0.5, 0, 2.5, 1.5, 4, 3.5]);
    });

    test("a rotation turns the segment and keeps its length and radius", () => {
        const capsule = fromMatrix(matrixOf([0, 0, 0], LOCAL_Y_TO_MINUS_X, [UNIT_SCALE, UNIT_SCALE, UNIT_SCALE]));
        expectSegment(capsule, [-1.5, 0, 0], [1.5, 0, 0]);
        expectClose(capsule.bounds, [-2, -0.5, -0.5, 2, 0.5, 0.5]);
    });

    test("the segment is the translation plus and minus column y times the half height under any matrix, sheared ones included", () => {
        const x = [1, 0.3, 0], y = [0.2, 2, 0.5], z = [0, -0.4, 1.5], translation = [3, -1, 2];
        const capsule = fromMatrix(matrixFromColumns(x, y, z, translation));
        const a = translation.map((value, k) => value - y[k] * HALF_HEIGHT_UNITS), b = translation.map((value, k) => value + y[k] * HALF_HEIGHT_UNITS);
        expectSegment(capsule, a, b);
        expect(capsule.radius).toBeCloseTo(RADIUS_UNITS * Math.hypot(...z), CLOSE_DIGITS);
        expectClose(capsule.bounds, segmentBounds(a, b, capsule.radius));
    });

    test("non-uniform scale widens the radius by the longer of the x and z columns and lengthens the segment by y", () => {
        const capsule = fromMatrix(matrixOf([0, 0, 0], NO_TURN, [0.5, 4, 1.5]));
        expect(capsule.radius).toBeCloseTo(RADIUS_UNITS * 1.5, CLOSE_DIGITS);
        expectSegment(capsule, [0, -4 * HALF_HEIGHT_UNITS, 0], [0, 4 * HALF_HEIGHT_UNITS, 0]);
        const widest = fromMatrix(matrixOf([0, 0, 0], NO_TURN, [3, 0.25, 1]));
        expect(widest.radius).toBeCloseTo(RADIUS_UNITS * 3, CLOSE_DIGITS);
    });

    test("a collapsed column y leaves a sphere-like capsule with no segment", () => {
        const capsule = fromMatrix(matrixOf([2, 0, 0], NO_TURN, [1, 0, 1]));
        expectSegment(capsule, [2, 0, 0], [2, 0, 0]);
        expectClose(capsule.bounds, [1.5, -0.5, -0.5, 2.5, 0.5, 0.5]);
    });

    test("a negative half height spans the same segment", () => {
        const matrix = matrixOf([0, 1, 0], LOCAL_Y_TO_Z, [UNIT_SCALE, UNIT_SCALE, UNIT_SCALE]);
        const positive = fromMatrix(matrix), negative = fromMatrix(matrix, RADIUS_UNITS, -HALF_HEIGHT_UNITS);
        expectSegment(negative, positive.low, positive.high);
        expect(negative.bounds).toEqual(positive.bounds);
    });
});

describe("dropCapsuleZ", () => {
    test("a capsule tilted out of the plane drops z from its centre and axis and shrinks its segment to the xy shadow", () => {
        const records = new ShapeRecords(ONE);
        setCapsule(records, FIRST, 1, 2, 7, 0.6, 0, 0.8, 2, RADIUS_UNITS);
        dropCapsuleZ(records, FIRST);
        const capsule = capsuleOf(records);
        expectSegment(capsule, [1 - 1.2, 2, 0], [1 + 1.2, 2, 0]);
        expectClose(capsule.bounds, [1 - 1.2 - RADIUS_UNITS, 2 - RADIUS_UNITS, -RADIUS_UNITS, 1 + 1.2 + RADIUS_UNITS, 2 + RADIUS_UNITS, RADIUS_UNITS]);
    });

    test("a capsule along z drops to a circle", () => {
        const records = new ShapeRecords(ONE);
        setCapsuleFromMatrix(records, FIRST, matrixOf([3, 4, 5], LOCAL_Y_TO_Z, [UNIT_SCALE, UNIT_SCALE, UNIT_SCALE]), START, RADIUS_UNITS, HALF_HEIGHT_UNITS);
        dropCapsuleZ(records, FIRST);
        const capsule = capsuleOf(records);
        expectSegment(capsule, [3, 4, 0], [3, 4, 0]);
        expectClose(capsule.bounds, [2.5, 3.5, -0.5, 3.5, 4.5, 0.5]);
    });

    test("its z range matches a dropped sphere of the same radius, and dropZ after it changes nothing", () => {
        const records = new ShapeRecords(2), sphere = 1;
        const tilt = [Math.sin(TILT_ABOUT_X_RADIANS / 2), 0, 0, Math.cos(TILT_ABOUT_X_RADIANS / 2)];
        setCapsuleFromMatrix(records, FIRST, matrixOf([0, 0, 9], tilt, [UNIT_SCALE, UNIT_SCALE, UNIT_SCALE]), START, RADIUS_UNITS, HALF_HEIGHT_UNITS);
        records.setSphere(sphere, 0, 0, 9, records.radius[FIRST]);
        dropCapsuleZ(records, FIRST);
        dropZ(records, sphere);
        const dropped = Array.from(records.bounds.subarray(0, AABB_STRIDE)), boxes = Array.from(records.boxes.subarray(0, BOX_STRIDE));
        dropZ(records, FIRST);
        expect(Array.from(records.bounds.subarray(0, AABB_STRIDE))).toEqual(dropped);
        expect(Array.from(records.boxes.subarray(0, BOX_STRIDE))).toEqual(boxes);
        expectClose([dropped[2], dropped[5]], [records.bounds[AABB_STRIDE + 2], records.bounds[AABB_STRIDE + 5]]);
        expectSegment(capsuleOf(records), [0, -HALF_HEIGHT_UNITS * Math.cos(TILT_ABOUT_X_RADIANS), 0], [0, HALF_HEIGHT_UNITS * Math.cos(TILT_ABOUT_X_RADIANS), 0]);
    });
});
