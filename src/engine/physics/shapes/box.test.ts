import {describe, expect, test} from "../../testing/harness";
import {AABB_MAX_X, AABB_MAX_Y, AABB_MAX_Z, AABB_MIN_X, AABB_MIN_Y, AABB_MIN_Z, AABB_STRIDE} from "../../datatypes/aabb";
import {MAT4_FLOATS} from "../../math/mat4Layout";
import {Mulberry32Random} from "../../math/randomSource";
import {LocalToWorld} from "../../translation/localToWorld";
import {AXIS_X, AXIS_Y, AXIS_Z, BOX_AXIS_0, BOX_AXIS_1, BOX_AXIS_2, BOX_CENTRE_X, BOX_CENTRE_Y, BOX_CENTRE_Z, BOX_HALF_0, BOX_HALF_1, BOX_HALF_2, BOX_STRIDE, writeAlignedBox, writeBoxBounds} from "./box";
import {writeBoxFromMatrix} from "./boxFromMatrix";

const START = 0;
const TURN_45_QZ = Math.sin(Math.PI / 8), TURN_45_QW = Math.cos(Math.PI / 8);
const CLOSE_DIGITS = 5;
const SHEARED_SEED = 23, MATRICES = 200;
const MIN_SCALE = 0.3, MAX_SCALE = 3, MIN_HALF = 0.1, MAX_HALF = 2, FIELD_UNITS = 20;
const TIGHT_UNITS = 1e-12;
const SIGNS = [-1, 1];
const CENTRE = [BOX_CENTRE_X, BOX_CENTRE_Y, BOX_CENTRE_Z], WORLD_AXES = [AXIS_X, AXIS_Y, AXIS_Z];
const MINIMA = [AABB_MIN_X, AABB_MIN_Y, AABB_MIN_Z], MAXIMA = [AABB_MAX_X, AABB_MAX_Y, AABB_MAX_Z];

function matrixOf(x: number, y: number, z: number, qz: number, qw: number, sx: number, sy: number, sz: number): Float32Array {
    const matrix = new Float32Array(MAT4_FLOATS);
    LocalToWorld.fromTRSAt(matrix, START, x, y, z, 0, 0, qz, qw, sx, sy, sz);
    return matrix;
}

function between(random: Mulberry32Random, min: number, max: number): number {
    return min + random.next() * (max - min);
}

function randomTrs(random: Mulberry32Random, scaled: boolean): Float32Array {
    const q = [random.next() - 0.5, random.next() - 0.5, random.next() - 0.5, random.next() - 0.5], length = Math.hypot(q[0], q[1], q[2], q[3]);
    const place = () => (random.next() - 0.5) * FIELD_UNITS, scale = () => scaled ? between(random, MIN_SCALE, MAX_SCALE) : 1;
    const matrix = new Float32Array(MAT4_FLOATS);
    LocalToWorld.fromTRSAt(matrix, START, place(), place(), place(), q[0] / length, q[1] / length, q[2] / length, q[3] / length, scale(), scale(), scale());
    return matrix;
}

function randomShearedMatrix(random: Mulberry32Random): Float32Array {
    const parent = randomTrs(random, true), child = randomTrs(random, false), matrix = new Float32Array(MAT4_FLOATS);
    LocalToWorld.mulAt(parent, START, child, START, matrix, START);
    return matrix;
}

function boxFrom(matrix: Float32Array, halfX: number, halfY: number, halfZ: number): Float64Array {
    const box = new Float64Array(BOX_STRIDE);
    writeBoxFromMatrix(matrix, START, halfX, halfY, halfZ, box, START);
    return box;
}

function boundsOf(box: Float64Array): Float64Array {
    const bounds = new Float64Array(AABB_STRIDE);
    writeBoxBounds(box, START, bounds, START);
    return bounds;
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

describe("writeBoxBounds", () => {
    test("an unrotated box spans its centre plus and minus its scaled half extents", () => {
        expectClose(boundsOf(boxFrom(matrixOf(10, 0, -5, 0, 1, 2, 1, 1), 1, 2, 3)), [8, -2, -8, 12, 2, -2]);
    });

    test("a box turned 45 degrees about z grows to its rotated corners", () => {
        expectClose(boundsOf(boxFrom(matrixOf(0, 0, 0, TURN_45_QZ, TURN_45_QW, 1, 1, 1), 1, 1, 1)), [-Math.SQRT2, -Math.SQRT2, -1, Math.SQRT2, Math.SQRT2, 1]);
    });

    test("the bounds of a box from a sheared matrix hold every corner and touch one on each face", () => {
        const random = new Mulberry32Random(SHEARED_SEED);
        for (let k = 0; k < MATRICES; k++) {
            const matrix = randomShearedMatrix(random);
            const box = boxFrom(matrix, between(random, MIN_HALF, MAX_HALF), between(random, MIN_HALF, MAX_HALF), between(random, MIN_HALF, MAX_HALF));
            const bounds = boundsOf(box), corners = cornersOf(box);
            WORLD_AXES.forEach((world, axis) => {
                const values = corners.map(corner => corner[world]), min = bounds[MINIMA[axis]], max = bounds[MAXIMA[axis]];
                values.forEach(value => {
                    expect(value).toBeGreaterThan(min - TIGHT_UNITS);
                    expect(value).toBeLessThan(max + TIGHT_UNITS);
                });
                expect(Math.abs(Math.min(...values) - min)).toBeLessThan(TIGHT_UNITS);
                expect(Math.abs(Math.max(...values) - max)).toBeLessThan(TIGHT_UNITS);
            });
        }
    });
});
