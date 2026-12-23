import {describe, expect, test} from "../../testing/harness";
import {AABB_MAX_X, AABB_MAX_Y, AABB_MAX_Z, AABB_MIN_X, AABB_MIN_Y, AABB_MIN_Z, AABB_STRIDE} from "../../datatypes/aabb";
import {MAT4_FLOATS} from "../../math/mat4Layout";
import {Mulberry32Random} from "../../math/randomSource";
import {LocalToWorld} from "../../translation/localToWorld";
import {AXIS_X, AXIS_Y, AXIS_Z, BOX_AXIS_0, BOX_AXIS_1, BOX_AXIS_2, BOX_CENTRE_X, BOX_CENTRE_Y, BOX_CENTRE_Z, BOX_HALF_0, BOX_HALF_1, BOX_HALF_2, BOX_STRIDE, writeBoxBounds} from "./box";
import {writeBoxFromMatrix} from "./boxFromMatrix";
import {COLUMN_STRIDE, COLUMN_X, COLUMN_Y, COLUMN_Z, ROW_X, ROW_Y, ROW_Z} from "./matrixColumns";

const START = 0;
const QUARTER_TURN_Q = Math.SQRT1_2;
const CLOSE_DIGITS = 5;
const AXES = [BOX_AXIS_0, BOX_AXIS_1, BOX_AXIS_2];
const HALVES = [BOX_HALF_0, BOX_HALF_1, BOX_HALF_2];
const COLUMNS = [COLUMN_X, COLUMN_Y, COLUMN_Z];
const BOX_CORNERS = 8;
const SHEARED_SEED = 7, UNSHEARED_SEED = 11, MATRICES = 200;
const MIN_SCALE = 0.3, MAX_SCALE = 3, MIN_HALF = 0.1, MAX_HALF = 2, FIELD_UNITS = 20;
const BOUNDS_SEED = 23, TIGHT_UNITS = 1e-12;
const SIGNS = [-1, 1];
const CENTRE = [BOX_CENTRE_X, BOX_CENTRE_Y, BOX_CENTRE_Z], WORLD_AXES = [AXIS_X, AXIS_Y, AXIS_Z];
const MINIMA = [AABB_MIN_X, AABB_MIN_Y, AABB_MIN_Z], MAXIMA = [AABB_MAX_X, AABB_MAX_Y, AABB_MAX_Z];
const VOLUME_TOLERANCE = 1e-9, FACE_TOLERANCE_UNITS = 1e-9, UNSHEARED_TOLERANCE = 1e-12;
const AXIS_DRIFT_PER_SKEW = 2;
const FLOOR_HALF_X = 2, FLOOR_HALF_Y = 0.1, FLOOR_HALF_Z = 2;
const STRETCH = 3, NO_STRETCH = 1;
const FLOOR_TURN_RADIANS = Math.PI / 6;
const HALF_ANGLE = 0.5;
const ABOUT_X = [1, 0, 0], ABOUT_Y = [0, 1, 0], ABOUT_Z = [0, 0, 1];

type Vector = [number, number, number];

function dot(box: Float64Array, a: number, b: number): number {
    return box[a + AXIS_X] * box[b + AXIS_X] + box[a + AXIS_Y] * box[b + AXIS_Y] + box[a + AXIS_Z] * box[b + AXIS_Z];
}

function expectOrthonormal(box: Float64Array, digits: number = CLOSE_DIGITS): void {
    for (const a of AXES) {
        for (const b of AXES) expect(dot(box, a, b)).toBeCloseTo(a === b ? 1 : 0, digits);
    }
}

function boxOf(matrix: Float32Array, halfX: number, halfY: number, halfZ: number): Float64Array {
    const box = new Float64Array(BOX_STRIDE);
    writeBoxFromMatrix(matrix, START, halfX, halfY, halfZ, box, START);
    return box;
}

function axisOf(box: Float64Array, axis: number): Vector {
    return [box[axis + AXIS_X], box[axis + AXIS_Y], box[axis + AXIS_Z]];
}

function columnOf(matrix: Float32Array, column: number): Vector {
    const o = column * COLUMN_STRIDE;
    return [matrix[o + ROW_X], matrix[o + ROW_Y], matrix[o + ROW_Z]];
}

function dotOf(a: Vector, b: Vector): number {
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function crossOf(a: Vector, b: Vector): Vector {
    return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function unitOf(a: Vector): Vector {
    const length = Math.hypot(a[0], a[1], a[2]);
    return [a[0] / length, a[1] / length, a[2] / length];
}

function largestColumnSkew(matrix: Float32Array): number {
    const [x, y, z] = COLUMNS.map(column => unitOf(columnOf(matrix, column)));
    return Math.max(Math.abs(dotOf(x, y)), Math.abs(dotOf(y, z)), Math.abs(dotOf(z, x)));
}

function determinantOf(matrix: Float32Array): number {
    return dotOf(columnOf(matrix, COLUMN_X), crossOf(columnOf(matrix, COLUMN_Y), columnOf(matrix, COLUMN_Z)));
}

function between(random: Mulberry32Random, min: number, max: number): number {
    return min + random.next() * (max - min);
}

function randomUnitQuaternion(random: Mulberry32Random): number[] {
    const q = [random.next() - 0.5, random.next() - 0.5, random.next() - 0.5, random.next() - 0.5], length = Math.hypot(q[0], q[1], q[2], q[3]);
    return q.map(value => value / length);
}

function quaternionAbout(axis: number[], radians: number): number[] {
    const s = Math.sin(radians * HALF_ANGLE);
    return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(radians * HALF_ANGLE)];
}

function trs(position: number[], rotation: number[], scale: number[]): Float32Array {
    const matrix = new Float32Array(MAT4_FLOATS);
    LocalToWorld.fromTRSAt(matrix, START, position[0], position[1], position[2], rotation[0], rotation[1], rotation[2], rotation[3], scale[0], scale[1], scale[2]);
    return matrix;
}

function childOf(parent: Float32Array, child: Float32Array): Float32Array {
    const matrix = new Float32Array(MAT4_FLOATS);
    LocalToWorld.mulAt(parent, START, child, START, matrix, START);
    return matrix;
}

function randomScale(random: Mulberry32Random): number[] {
    return [between(random, MIN_SCALE, MAX_SCALE), between(random, MIN_SCALE, MAX_SCALE), between(random, MIN_SCALE, MAX_SCALE)];
}

function randomPosition(random: Mulberry32Random): number[] {
    return [(random.next() - 0.5) * FIELD_UNITS, (random.next() - 0.5) * FIELD_UNITS, (random.next() - 0.5) * FIELD_UNITS];
}

function randomHalves(random: Mulberry32Random): number[] {
    return [between(random, MIN_HALF, MAX_HALF), between(random, MIN_HALF, MAX_HALF), between(random, MIN_HALF, MAX_HALF)];
}

function randomShearedMatrix(random: Mulberry32Random): Float32Array {
    const parent = trs(randomPosition(random), randomUnitQuaternion(random), randomScale(random));
    return childOf(parent, trs(randomPosition(random), randomUnitQuaternion(random), [1, 1, 1]));
}

function columnOrderBox(matrix: Float32Array, halves: number[]): {axes: Vector[], halves: number[]} {
    const [cx, cy, cz] = COLUMNS.map(column => columnOf(matrix, column));
    const ax = unitOf(cx), along = dotOf(cy, ax);
    const ay = unitOf([cy[0] - along * ax[0], cy[1] - along * ax[1], cy[2] - along * ax[2]]);
    return {axes: [ax, ay, crossOf(ax, ay)], halves: [cx, cy, cz].map((column, k) => halves[k] * Math.hypot(column[0], column[1], column[2]))};
}

function expectKeepsFloorFaces(parentScale: number[], childRotation: number[]): void {
    const halves = [FLOOR_HALF_X, FLOOR_HALF_Y, FLOOR_HALF_Z];
    const matrix = childOf(trs([1, 2, 3], [0, 0, 0, 1], parentScale), trs([0.5, 0, -0.5], childRotation, [1, 1, 1]));
    const box = boxOf(matrix, FLOOR_HALF_X, FLOOR_HALF_Y, FLOOR_HALF_Z);
    const normal = unitOf(crossOf(columnOf(matrix, COLUMN_Z), columnOf(matrix, COLUMN_X)));
    const thin = axisOf(box, BOX_AXIS_1);
    expect(Math.abs(dotOf(thin, normal))).toBeCloseTo(1, CLOSE_DIGITS + CLOSE_DIGITS);
    const drawnFace = Math.abs(halves[COLUMN_Y] * dotOf(columnOf(matrix, COLUMN_Y), normal));
    const boxFace = Math.abs(box[BOX_HALF_1] * dotOf(thin, normal));
    expect(Math.abs(boxFace - drawnFace)).toBeLessThan(FACE_TOLERANCE_UNITS);
}

function cornersOf(box: Float64Array): number[][] {
    const corners: number[][] = [];
    for (const a of SIGNS) {
        for (const b of SIGNS) {
            for (const c of SIGNS) {
                corners.push(WORLD_AXES.map((world, k) => box[CENTRE[k]] + a * box[BOX_HALF_0] * box[BOX_AXIS_0 + world]
                    + b * box[BOX_HALF_1] * box[BOX_AXIS_1 + world] + c * box[BOX_HALF_2] * box[BOX_AXIS_2 + world]));
            }
        }
    }
    return corners;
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

    test("a zero scale still yields orthonormal axes and a flat box", () => {
        const matrix = new Float32Array(MAT4_FLOATS);
        LocalToWorld.fromTRSAt(matrix, START, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1);
        const box = boxOf(matrix, 1, 1, 1);
        expectOrthonormal(box);
        expect([box[BOX_HALF_0], box[BOX_HALF_1], box[BOX_HALF_2]]).toEqual([0, 0, 1]);
    });

    test("a sheared matrix gives orthonormal right-handed axes and the volume of the slanted box", () => {
        const random = new Mulberry32Random(SHEARED_SEED);
        for (let k = 0; k < MATRICES; k++) {
            const matrix = randomShearedMatrix(random), [hx, hy, hz] = randomHalves(random), box = boxOf(matrix, hx, hy, hz);
            expectOrthonormal(box, CLOSE_DIGITS + CLOSE_DIGITS);
            const handedness = dotOf(axisOf(box, BOX_AXIS_2), crossOf(axisOf(box, BOX_AXIS_0), axisOf(box, BOX_AXIS_1)));
            expect(handedness).toBeCloseTo(1, CLOSE_DIGITS + CLOSE_DIGITS);
            const volume = BOX_CORNERS * box[BOX_HALF_0] * box[BOX_HALF_1] * box[BOX_HALF_2];
            const slantedVolume = BOX_CORNERS * Math.abs(determinantOf(matrix)) * hx * hy * hz;
            expect(Math.abs(volume - slantedVolume) / slantedVolume).toBeLessThan(VOLUME_TOLERANCE);
        }
    });

    test("a floor turned about any axis under a parent stretched across it keeps its drawn top and bottom faces", () => {
        expectKeepsFloorFaces([STRETCH, NO_STRETCH, NO_STRETCH], quaternionAbout(ABOUT_Z, FLOOR_TURN_RADIANS));
        expectKeepsFloorFaces([NO_STRETCH, NO_STRETCH, STRETCH], quaternionAbout(ABOUT_X, FLOOR_TURN_RADIANS));
        expectKeepsFloorFaces([STRETCH, NO_STRETCH, NO_STRETCH], quaternionAbout(ABOUT_Y, FLOOR_TURN_RADIANS));
    });

    test("without shear the box matches the column-order box: halves exactly, axes up to sign and the float32 skew of the columns", () => {
        const random = new Mulberry32Random(UNSHEARED_SEED);
        for (let k = 0; k < MATRICES; k++) {
            const halves = randomHalves(random), matrix = trs(randomPosition(random), randomUnitQuaternion(random), randomScale(random));
            const box = boxOf(matrix, halves[0], halves[1], halves[2]), expected = columnOrderBox(matrix, halves);
            const axisTolerance = AXIS_DRIFT_PER_SKEW * largestColumnSkew(matrix) + UNSHEARED_TOLERANCE;
            AXES.forEach((axis, a) => {
                const actual = axisOf(box, axis), sign = Math.sign(dotOf(actual, expected.axes[a]));
                actual.forEach((value, k) => expect(Math.abs(value - sign * expected.axes[a][k])).toBeLessThan(axisTolerance));
            });
            HALVES.forEach((half, a) => expect(Math.abs(box[half] - expected.halves[a])).toBeLessThan(UNSHEARED_TOLERANCE));
        }
    });
});

describe("writeBoxBounds", () => {
    test("the bounds of a box from a sheared matrix hold every corner and touch one on each face", () => {
        const random = new Mulberry32Random(BOUNDS_SEED);
        for (let k = 0; k < MATRICES; k++) {
            const matrix = randomShearedMatrix(random);
            const [hx, hy, hz] = randomHalves(random), box = boxOf(matrix, hx, hy, hz), bounds = new Float64Array(AABB_STRIDE), corners = cornersOf(box);
            writeBoxBounds(box, START, bounds, START);
            WORLD_AXES.forEach((world, axis) => {
                const values = corners.map(corner => corner[world]), min = bounds[MINIMA[axis]], max = bounds[MAXIMA[axis]];
                expect(Math.abs(Math.min(...values) - min)).toBeLessThan(TIGHT_UNITS);
                expect(Math.abs(Math.max(...values) - max)).toBeLessThan(TIGHT_UNITS);
            });
        }
    });
});
