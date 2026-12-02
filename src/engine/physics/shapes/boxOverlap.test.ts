import {describe, expect, test} from "../../testing/harness";
import {MAT4_FLOATS} from "../../math/mat4Layout";
import {Mulberry32Random} from "../../math/randomSource";
import {LocalToWorld} from "../../translation/localToWorld";
import {BOX_AXIS_0, BOX_AXIS_1, BOX_AXIS_2, BOX_CENTRE_X, BOX_HALF_0, BOX_STRIDE} from "./box";
import {writeBoxFromMatrix} from "./boxFromMatrix";
import {boxOverlapsBox, sphereOverlapsBox} from "./boxOverlap";

const START = 0;
const GAP = 0.01;
const TURN_45_QZ = Math.sin(Math.PI / 8), TURN_45_QW = Math.cos(Math.PI / 8);
const NO_TURN_QZ = 0, NO_TURN_QW = 1;
const RANDOM_PAIRS = 3000, RANDOM_SEED = 20261127, SPREAD_UNITS = 3, MIN_HALF_UNITS = 0.2, MAX_HALF_UNITS = 1.5;
const AXES = [BOX_AXIS_0, BOX_AXIS_1, BOX_AXIS_2];
const SIGNS = [-1, 1];

function boxOf(x: number, y: number, z: number, qx: number, qy: number, qz: number, qw: number, halfX: number, halfY: number, halfZ: number): Float64Array {
    const matrix = new Float32Array(MAT4_FLOATS), box = new Float64Array(BOX_STRIDE);
    const length = Math.hypot(qx, qy, qz, qw);
    LocalToWorld.fromTRSAt(matrix, START, x, y, z, qx / length, qy / length, qz / length, qw / length, 1, 1, 1);
    writeBoxFromMatrix(matrix, START, halfX, halfY, halfZ, box, START);
    return box;
}

function corner(box: Float64Array, signs: number[]): number[] {
    return [0, 1, 2].map(c => box[BOX_CENTRE_X + c] + AXES.reduce((sum, axis, k) => sum + signs[k] * box[BOX_HALF_0 + k] * box[axis + c], 0));
}

function segmentHitsBox(from: number[], to: number[], box: Float64Array): boolean {
    let enter = 0, exit = 1;
    for (let k = 0; k < AXES.length; k++) {
        const axis = AXES[k], half = box[BOX_HALF_0 + k];
        const start = [0, 1, 2].reduce((sum, c) => sum + (from[c] - box[BOX_CENTRE_X + c]) * box[axis + c], 0);
        const delta = [0, 1, 2].reduce((sum, c) => sum + (to[c] - from[c]) * box[axis + c], 0);
        if (delta === 0) {
            if (Math.abs(start) > half) return false;
            continue;
        }
        const t0 = (-half - start) / delta, t1 = (half - start) / delta;
        enter = Math.max(enter, Math.min(t0, t1));
        exit = Math.min(exit, Math.max(t0, t1));
        if (enter > exit) return false;
    }
    return true;
}

function edgesHit(a: Float64Array, b: Float64Array): boolean {
    for (const s0 of SIGNS) for (const s1 of SIGNS) for (const s2 of SIGNS) {
        for (let k = 0; k < AXES.length; k++) {
            const flipped = [s0, s1, s2];
            if (flipped[k] > 0) continue;
            const from = corner(a, flipped);
            flipped[k] = -flipped[k];
            if (segmentHitsBox(from, corner(a, flipped), b)) return true;
        }
    }
    return false;
}

describe("sphereOverlapsBox", () => {
    const aligned = boxOf(0, 0, 0, 0, 0, NO_TURN_QZ, NO_TURN_QW, 1, 1, 1);
    const turned = boxOf(0, 0, 0, 0, 0, TURN_45_QZ, TURN_45_QW, 1, 1, 1);

    test("touches a face at exactly its radius, misses just beyond", () => {
        expect(sphereOverlapsBox(2, 0, 0, 1, aligned, START)).toBe(true);
        expect(sphereOverlapsBox(2 + GAP, 0, 0, 1, aligned, START)).toBe(false);
    });

    test("a sphere by the unrotated corner hits the unrotated box and misses the turned one", () => {
        expect(sphereOverlapsBox(1.3, 1.3, 0, 0.5, aligned, START)).toBe(true);
        expect(sphereOverlapsBox(1.3, 1.3, 0, 0.5, turned, START)).toBe(false);
    });

    test("the turned box reaches further along its diagonal", () => {
        expect(sphereOverlapsBox(1.6, 0, 0, 0.2, aligned, START)).toBe(false);
        expect(sphereOverlapsBox(1.6, 0, 0, 0.2, turned, START)).toBe(true);
    });
});

describe("boxOverlapsBox", () => {
    const aligned = boxOf(0, 0, 0, 0, 0, NO_TURN_QZ, NO_TURN_QW, 1, 1, 1);

    test("boxes sharing a face overlap, boxes just apart do not", () => {
        expect(boxOverlapsBox(aligned, START, boxOf(2, 0, 0, 0, 0, NO_TURN_QZ, NO_TURN_QW, 1, 1, 1), START)).toBe(true);
        expect(boxOverlapsBox(aligned, START, boxOf(2 + GAP, 0, 0, 0, 0, NO_TURN_QZ, NO_TURN_QW, 1, 1, 1), START)).toBe(false);
    });

    test("a box by the corner hits unrotated and misses turned 45 degrees", () => {
        expect(boxOverlapsBox(aligned, START, boxOf(1.9, 1.9, 0, 0, 0, NO_TURN_QZ, NO_TURN_QW, 1, 1, 1), START)).toBe(true);
        expect(boxOverlapsBox(aligned, START, boxOf(1.9, 1.9, 0, 0, 0, TURN_45_QZ, TURN_45_QW, 1, 1, 1), START)).toBe(false);
    });

    test("agrees with an edge-crossing reference on random oriented boxes, edge-edge contacts included", () => {
        const random = new Mulberry32Random(RANDOM_SEED);
        const between = (min: number, max: number) => min + random.next() * (max - min);
        const randomBox = () => boxOf(between(-SPREAD_UNITS, SPREAD_UNITS), between(-SPREAD_UNITS, SPREAD_UNITS), between(-SPREAD_UNITS, SPREAD_UNITS),
            between(-1, 1), between(-1, 1), between(-1, 1), between(-1, 1),
            between(MIN_HALF_UNITS, MAX_HALF_UNITS), between(MIN_HALF_UNITS, MAX_HALF_UNITS), between(MIN_HALF_UNITS, MAX_HALF_UNITS));
        let overlapping = 0, mismatches = 0;
        for (let pair = 0; pair < RANDOM_PAIRS; pair++) {
            const a = randomBox(), b = randomBox();
            const expected = edgesHit(a, b) || edgesHit(b, a);
            if (expected) overlapping++;
            if (boxOverlapsBox(a, START, b, START) !== expected || boxOverlapsBox(b, START, a, START) !== expected) mismatches++;
        }
        expect(mismatches).toBe(0);
        expect(overlapping).toBeGreaterThan(RANDOM_PAIRS / 10);
    });
});
