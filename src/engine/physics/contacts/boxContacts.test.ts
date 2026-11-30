import {describe, expect, test} from "../../testing/harness";
import {Mulberry32Random} from "../../math/randomSource";
import {BOX_AXIS_0, BOX_AXIS_1, BOX_AXIS_2, BOX_CENTRE_X, BOX_HALF_0, BOX_STRIDE, writeAlignedBox, writeAxis} from "../shapes/box";
import {boxOverlapsBox} from "../shapes/boxOverlap";
import {collideBoxesInto} from "./boxContacts";
import {edgeCode, edgeFeature} from "./contactFeatures";
import {ContactManifolds, MAX_MANIFOLD_POINTS, NO_MANIFOLD} from "./contactManifolds";

type Quaternion = readonly [number, number, number, number];

const START = 0;
const NO_TURN: Quaternion = [0, 0, 0, 1];
const KEEP_Z = false, IGNORE_Z = true;
const CLOSE_DIGITS = 9;
const SINK = 0.01;
const HALF_UNIT = 0.5;
const FLOOR_HALF = 10;
const TINY_SHIFT = 1e-5, TINY_TURN_RADIANS = 1e-4;
const POSITIVE = 1, NEGATIVE = -1;
const RANDOM_PAIRS = 3000, RANDOM_SEED = 20261129, SPREAD_UNITS = 3, MIN_HALF_UNITS = 0.2, MAX_HALF_UNITS = 1.5;
const INSIDE_TOLERANCE_UNITS = 1e-9;
const AXES = [BOX_AXIS_0, BOX_AXIS_1, BOX_AXIS_2];
const SIGNS = [-1, 1];

interface Manifold {
    normal: number[];
    points: number[][];
    depths: number[];
    features: number[];
}

function about(x: number, y: number, z: number, radians: number): Quaternion {
    const scale = Math.sin(radians / 2) / Math.hypot(x, y, z);
    return [x * scale, y * scale, z * scale, Math.cos(radians / 2)];
}

function then(first: Quaternion, second: Quaternion): Quaternion {
    const [ax, ay, az, aw] = second, [bx, by, bz, bw] = first;
    return [aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx, aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz];
}

function box(x: number, y: number, z: number, halfX: number, halfY: number, halfZ: number, turn: Quaternion = NO_TURN): Float64Array {
    const result = new Float64Array(BOX_STRIDE), [qx, qy, qz, qw] = turn;
    writeAlignedBox(result, START, x, y, z, halfX, halfY, halfZ);
    writeAxis(result, BOX_AXIS_0, 1 - 2 * (qy * qy + qz * qz), 2 * (qx * qy + qw * qz), 2 * (qx * qz - qw * qy));
    writeAxis(result, BOX_AXIS_1, 2 * (qx * qy - qw * qz), 1 - 2 * (qx * qx + qz * qz), 2 * (qy * qz + qw * qx));
    writeAxis(result, BOX_AXIS_2, 2 * (qx * qz + qw * qy), 2 * (qy * qz - qw * qx), 1 - 2 * (qx * qx + qy * qy));
    return result;
}

function read(out: ContactManifolds, manifold: number): Manifold {
    const first = out.firstPoint[manifold], count = out.pointCount[manifold];
    const indices = Array.from({length: count}, (_, k) => first + k);
    return {
        normal: [out.normalX[manifold], out.normalY[manifold], out.normalZ[manifold]],
        points: indices.map(p => [out.pointX[p], out.pointY[p], out.pointZ[p]]),
        depths: indices.map(p => out.depth[p]),
        features: indices.map(p => out.feature[p]),
    };
}

function collide(a: Float64Array, b: Float64Array, ignoreZ: boolean): Manifold | undefined {
    const out = new ContactManifolds();
    const manifold = collideBoxesInto(out, a, START, b, START, ignoreZ);
    return manifold === NO_MANIFOLD ? undefined : read(out, manifold);
}

function expectClose(actual: number[], expected: number[]): void {
    expect(actual.length).toBe(expected.length);
    actual.forEach((value, k) => expect(value).toBeCloseTo(expected[k], CLOSE_DIGITS));
}

function sortedPoints(manifold: Manifold): number[][] {
    return [...manifold.points].sort((p, q) => p[0] - q[0] || p[1] - q[1] || p[2] - q[2]);
}

function expectSamePoints(actual: Manifold, expected: number[][]): void {
    const sortedExpected = [...expected].sort((p, q) => p[0] - q[0] || p[1] - q[1] || p[2] - q[2]);
    const sortedActual = sortedPoints(actual);
    expect(sortedActual.length).toBe(sortedExpected.length);
    sortedActual.forEach((point, k) => expectClose(point, sortedExpected[k]));
}

function sortedFeatures(manifold: Manifold): number[] {
    return [...manifold.features].sort((p, q) => p - q);
}

function local(boxData: Float64Array, point: number[]): number[] {
    return AXES.map(axis => [0, 1, 2].reduce((sum, c) => sum + (point[c] - boxData[BOX_CENTRE_X + c]) * boxData[axis + c], 0));
}

function withinInflated(boxData: Float64Array, point: number[], inflation: number): boolean {
    return local(boxData, point).every((along, k) => Math.abs(along) <= boxData[BOX_HALF_0 + k] + inflation);
}

function corner(boxData: Float64Array, signs: number[]): number[] {
    return [0, 1, 2].map(c => boxData[BOX_CENTRE_X + c] + AXES.reduce((sum, axis, k) => sum + signs[k] * boxData[BOX_HALF_0 + k] * boxData[axis + c], 0));
}

function segmentHitsBox(from: number[], to: number[], boxData: Float64Array): boolean {
    let enter = 0, exit = 1;
    for (let k = 0; k < AXES.length; k++) {
        const axis = AXES[k], half = boxData[BOX_HALF_0 + k];
        const start = [0, 1, 2].reduce((sum, c) => sum + (from[c] - boxData[BOX_CENTRE_X + c]) * boxData[axis + c], 0);
        const delta = [0, 1, 2].reduce((sum, c) => sum + (to[c] - from[c]) * boxData[axis + c], 0);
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

function shifted(boxData: Float64Array, x: number, y: number, z: number): Float64Array {
    const moved = boxData.slice();
    moved[BOX_CENTRE_X] += x;
    moved[BOX_CENTRE_X + 1] += y;
    moved[BOX_CENTRE_X + 2] += z;
    return moved;
}

describe("collideBoxesInto", () => {
    const floor = box(0, -HALF_UNIT, 0, FLOOR_HALF, HALF_UNIT, FLOOR_HALF);
    const restingCube = box(0, HALF_UNIT - SINK, 0, HALF_UNIT, HALF_UNIT, HALF_UNIT);

    test("a cube resting flat on a floor touches at its four bottom corners, normal up from floor to cube", () => {
        const contact = collide(floor, restingCube, KEEP_Z)!;
        expect(contact.normal).toEqual([0, 1, 0]);
        expect(contact.points.length).toBe(MAX_MANIFOLD_POINTS);
        contact.depths.forEach(depth => expect(depth).toBeCloseTo(SINK, CLOSE_DIGITS));
        expectSamePoints(contact, SIGNS.flatMap(x => SIGNS.map(z => [x * HALF_UNIT, -SINK / 2, z * HALF_UNIT])));
        expect(new Set(contact.features).size).toBe(MAX_MANIFOLD_POINTS);
    });

    test("the resting cube keeps its feature ids after a tiny shift and twist", () => {
        const before = collide(floor, restingCube, KEEP_Z)!;
        const nudged = box(TINY_SHIFT, HALF_UNIT - SINK + TINY_SHIFT, -TINY_SHIFT, HALF_UNIT, HALF_UNIT, HALF_UNIT,
            then(about(0, 1, 0, TINY_TURN_RADIANS), about(1, 0, 0, TINY_TURN_RADIANS)));
        const after = collide(floor, nudged, KEEP_Z)!;
        expect(sortedFeatures(after)).toEqual(sortedFeatures(before));
    });

    test("a cube standing on a corner touches once at that corner", () => {
        const cornerDown = about(-1, 0, 1, Math.acos(1 / Math.sqrt(3)));
        const cube = box(0, HALF_UNIT * Math.sqrt(3) - SINK, 0, HALF_UNIT, HALF_UNIT, HALF_UNIT, cornerDown);
        const contact = collide(floor, cube, KEEP_Z)!;
        expectClose(contact.normal, [0, 1, 0]);
        expect(contact.points.length).toBe(1);
        expect(contact.depths[0]).toBeCloseTo(SINK, CLOSE_DIGITS);
        expectClose(contact.points[0], [0, -SINK / 2, 0]);
    });

    test("a cube balanced on an edge touches at the edge's two ends", () => {
        const cube = box(0, HALF_UNIT * Math.SQRT2 - SINK, 0, HALF_UNIT, HALF_UNIT, HALF_UNIT, about(0, 0, 1, Math.PI / 4));
        const contact = collide(floor, cube, KEEP_Z)!;
        expectClose(contact.normal, [0, 1, 0]);
        contact.depths.forEach(depth => expect(depth).toBeCloseTo(SINK, CLOSE_DIGITS));
        expectSamePoints(contact, [[0, -SINK / 2, -HALF_UNIT], [0, -SINK / 2, HALF_UNIT]]);
        expect(new Set(contact.features).size).toBe(2);
    });

    test("crossed edges touch once, edge to edge, midway between the edges", () => {
        const ridge = HALF_UNIT * Math.SQRT2;
        const below = box(0, 0, 0, HALF_UNIT, HALF_UNIT, HALF_UNIT, about(0, 0, 1, Math.PI / 4));
        const above = box(0, 2 * ridge - SINK, 0, HALF_UNIT, HALF_UNIT, HALF_UNIT, about(1, 0, 0, Math.PI / 4));
        const contact = collide(below, above, KEEP_Z)!;
        expectClose(contact.normal, [0, 1, 0]);
        expect(contact.points.length).toBe(1);
        expect(contact.depths[0]).toBeCloseTo(SINK, CLOSE_DIGITS);
        expectClose(contact.points[0], [0, ridge - SINK / 2, 0]);
        expect(contact.features).toEqual([edgeFeature(edgeCode(2, POSITIVE, POSITIVE), edgeCode(0, NEGATIVE, POSITIVE))]);
    });

    test("a cube twisted on a twisted cube reduces the octagon of overlap to four points inside both", () => {
        const lower = box(0, 0, 0, HALF_UNIT, HALF_UNIT, HALF_UNIT, about(0, 1, 0, Math.PI / 6));
        const upper = box(0, 2 * HALF_UNIT - SINK, 0, HALF_UNIT, HALF_UNIT, HALF_UNIT, about(0, 1, 0, Math.PI / 6 + Math.PI / 4));
        const contact = collide(lower, upper, KEEP_Z)!;
        expectClose(contact.normal, [0, 1, 0]);
        expect(contact.points.length).toBe(MAX_MANIFOLD_POINTS);
        expect(new Set(contact.features).size).toBe(MAX_MANIFOLD_POINTS);
        contact.depths.forEach(depth => expect(depth).toBeCloseTo(SINK, CLOSE_DIGITS));
        contact.points.forEach(point => {
            expect(withinInflated(lower, point, SINK)).toBe(true);
            expect(withinInflated(upper, point, SINK)).toBe(true);
        });
    });

    test("a turned box sinking into another turned box pushes along the shallower face", () => {
        const turn = then(about(1, 2, 3, 0.4), about(0, 1, 0, 0.3));
        const lower = box(0.2, -0.1, 0.3, 1.2, 0.4, 0.9, turn);
        const lift = 0.4 + 0.3 - SINK, up = [2 * (turn[0] * turn[1] - turn[3] * turn[2]), 1 - 2 * (turn[0] * turn[0] + turn[2] * turn[2]), 2 * (turn[1] * turn[2] + turn[3] * turn[0])];
        const upper = box(0.2 + up[0] * lift, -0.1 + up[1] * lift, 0.3 + up[2] * lift, 0.5, 0.3, 0.6, then(about(0, 1, 0, 0.5), turn));
        const contact = collide(lower, upper, KEEP_Z)!;
        expectClose(contact.normal, up);
        expect(contact.points.length).toBe(MAX_MANIFOLD_POINTS);
        contact.depths.forEach(depth => expect(depth).toBeCloseTo(SINK, CLOSE_DIGITS));
    });

    test("exactly touching boxes give zero-depth points, boxes apart give no manifold", () => {
        const left = box(0, 0, 0, 1, 1, 1);
        const touching = collide(left, box(2, 0.3, 0, 1, 1, 1), KEEP_Z)!;
        expect(touching.points.length).toBe(MAX_MANIFOLD_POINTS);
        touching.depths.forEach(depth => expect(depth).toBe(0));
        const out = new ContactManifolds();
        expect(collideBoxesInto(out, left, START, box(2.001, 0.3, 0, 1, 1, 1), START, KEEP_Z)).toBe(NO_MANIFOLD);
        expect([out.count, out.pointTotal]).toEqual([0, 0]);
    });

    test("swapping the boxes negates the normal and keeps points and depths", () => {
        const pairs = [
            [floor, restingCube],
            [floor, box(0, HALF_UNIT * Math.SQRT2 - SINK, 0, HALF_UNIT, HALF_UNIT, HALF_UNIT, about(0, 0, 1, Math.PI / 4))],
            [box(0, 0, 0, HALF_UNIT, HALF_UNIT, HALF_UNIT, about(0, 0, 1, Math.PI / 4)),
                box(0, Math.SQRT2 - SINK, 0, HALF_UNIT, HALF_UNIT, HALF_UNIT, about(1, 0, 0, Math.PI / 4))],
        ];
        for (const [a, b] of pairs) {
            const forward = collide(a, b, KEEP_Z)!, backward = collide(b, a, KEEP_Z)!;
            expectClose(backward.normal, forward.normal.map(v => -v));
            expectSamePoints(backward, forward.points);
            expectClose([...backward.depths].sort(), [...forward.depths].sort());
        }
    });

    test("ignoring z, two z-turned rectangles touch in the plane at no more than two points", () => {
        const thin = box(0, 0, 0, 2, HALF_UNIT, HALF_UNIT, about(0, 0, 1, 0.2));
        for (const halfZ of [HALF_UNIT, 3]) {
            const tilted = box(0.5, 0.8, 0, 0.6, 0.4, halfZ, about(0, 0, 1, -0.5));
            const contact = collide(thin, tilted, IGNORE_Z)!;
            expect(contact.normal[2]).toBe(0);
            expect(Math.hypot(contact.normal[0], contact.normal[1])).toBeCloseTo(1, CLOSE_DIGITS);
            expect(contact.points.length).toBeLessThan(3);
            contact.points.forEach(point => expect(point[2]).toBe(0));
            contact.depths.forEach(depth => expect(depth).toBeGreaterThan(0));
        }
    });

    test("ignoring z, flat rectangles resting on each other touch at the two bottom corners", () => {
        const ground = box(0, -HALF_UNIT, 0, FLOOR_HALF, HALF_UNIT, 0);
        for (const halfZ of [0, HALF_UNIT]) {
            const contact = collide(ground, box(0, HALF_UNIT - SINK, 0, HALF_UNIT, HALF_UNIT, halfZ), IGNORE_Z)!;
            expect(contact.normal).toEqual([0, 1, 0]);
            contact.depths.forEach(depth => expect(depth).toBeCloseTo(SINK, CLOSE_DIGITS));
            expectSamePoints(contact, [[-HALF_UNIT, -SINK / 2, 0], [HALF_UNIT, -SINK / 2, 0]]);
            expect(new Set(contact.features).size).toBe(2);
        }
    });

    test("ignoring z, a turned flat rectangle meets a flat floor in the plane", () => {
        const ground = box(0, -HALF_UNIT, 0, FLOOR_HALF, HALF_UNIT, 0);
        const turned = box(0, HALF_UNIT * Math.SQRT2 - SINK, 0, HALF_UNIT, HALF_UNIT, 0, about(0, 0, 1, Math.PI / 4));
        const contact = collide(ground, turned, IGNORE_Z)!;
        expect(contact.normal[2]).toBe(0);
        expectClose(contact.normal, [0, 1, 0]);
        expect(contact.points.length).toBe(1);
        expectClose(contact.points[0], [0, -SINK / 2, 0]);
    });

    test("agrees with an edge-crossing reference on random oriented boxes and keeps every manifold well formed", () => {
        const random = new Mulberry32Random(RANDOM_SEED);
        const between = (min: number, max: number) => min + random.next() * (max - min);
        const randomTurn = (): Quaternion => {
            const q: Quaternion = [between(-1, 1), between(-1, 1), between(-1, 1), between(-1, 1)];
            const length = Math.hypot(...q);
            return [q[0] / length, q[1] / length, q[2] / length, q[3] / length];
        };
        const randomBox = () => box(between(-SPREAD_UNITS, SPREAD_UNITS), between(-SPREAD_UNITS, SPREAD_UNITS), between(-SPREAD_UNITS, SPREAD_UNITS),
            between(MIN_HALF_UNITS, MAX_HALF_UNITS), between(MIN_HALF_UNITS, MAX_HALF_UNITS), between(MIN_HALF_UNITS, MAX_HALF_UNITS), randomTurn());
        let overlapping = 0, missed = 0, spurious = 0, malformed = 0, outside = 0;
        for (let pair = 0; pair < RANDOM_PAIRS; pair++) {
            const a = randomBox(), b = randomBox();
            const expected = edgesHit(a, b) || edgesHit(b, a);
            const contact = collide(a, b, KEEP_Z);
            if (expected) overlapping++;
            if (expected && contact === undefined) missed++;
            if (contact === undefined) continue;
            if (!boxOverlapsBox(a, START, b, START)) spurious++;
            const unit = Math.abs(Math.hypot(...contact.normal) - 1) < INSIDE_TOLERANCE_UNITS;
            const counted = contact.points.length >= 1 && contact.points.length <= MAX_MANIFOLD_POINTS;
            if (!unit || !counted || contact.depths.some(depth => depth < 0) || new Set(contact.features).size !== contact.features.length) malformed++;
            contact.points.forEach((point, k) => {
                const reach = contact.depths[k] + INSIDE_TOLERANCE_UNITS;
                if (!withinInflated(a, point, reach) || !withinInflated(b, point, reach)) outside++;
            });
        }
        expect([missed, spurious, malformed, outside]).toEqual([0, 0, 0, 0]);
        expect(overlapping).toBeGreaterThan(RANDOM_PAIRS / 10);
    });

    test("pushing B out along the normal by the deepest point's depth leaves the boxes at most touching", () => {
        const random = new Mulberry32Random(RANDOM_SEED);
        const between = (min: number, max: number) => min + random.next() * (max - min);
        let checked = 0, stillSunk = 0;
        for (let pair = 0; pair < RANDOM_PAIRS; pair++) {
            const turnA = about(between(-1, 1), between(-1, 1), between(-1, 1), between(0, Math.PI));
            const turnB = about(between(-1, 1), between(-1, 1), between(-1, 1), between(0, Math.PI));
            const a = box(0, 0, 0, between(MIN_HALF_UNITS, MAX_HALF_UNITS), between(MIN_HALF_UNITS, MAX_HALF_UNITS), between(MIN_HALF_UNITS, MAX_HALF_UNITS), turnA);
            const b = box(between(-2, 2), between(-2, 2), between(-2, 2), between(MIN_HALF_UNITS, MAX_HALF_UNITS), between(MIN_HALF_UNITS, MAX_HALF_UNITS), between(MIN_HALF_UNITS, MAX_HALF_UNITS), turnB);
            const contact = collide(a, b, KEEP_Z);
            if (contact === undefined) continue;
            checked++;
            const push = Math.max(...contact.depths) + SINK;
            const after = collide(a, shifted(b, contact.normal[0] * push, contact.normal[1] * push, contact.normal[2] * push), KEEP_Z);
            if (after !== undefined) stillSunk++;
        }
        expect(checked).toBeGreaterThan(RANDOM_PAIRS / 10);
        expect(stillSunk).toBe(0);
    });
});
