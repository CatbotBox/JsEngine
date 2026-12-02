import {describe, expect, test} from "../../testing/harness";
import {Mulberry32Random} from "../../math/randomSource";
import {Vec3, Vec4} from "../../math/types/vec";
import {CAPSULE_SHAPE_EXTENSION} from "../capsuleShapeExtension";
import {alongAxis, axisOffset, BOX_AXES, halfExtent} from "../contacts/boxAxes";
import {installShapeExtension} from "../shapeExtensions";
import {shapesOverlap} from "../shapeOverlap";
import {ShapeRecords} from "../shapeRecords";
import {BOX_CENTRE_X, BOX_CENTRE_Y, BOX_CENTRE_Z, BOX_STRIDE} from "./box";
import {setCapsule, SHAPE_CAPSULE} from "./capsule";
import {SegmentInBox} from "./segmentInBox";

installShapeExtension(SHAPE_CAPSULE, CAPSULE_SHAPE_EXTENSION);

const CAPSULE = 0, OTHER = 1, SHAPES = 2;
const JUST_INSIDE = 1 + 1e-9, JUST_OUTSIDE = 1 - 1e-9;
const ROTATED_JUST_INSIDE = 1 + 1e-5, ROTATED_JUST_OUTSIDE = 1 - 1e-5;
const SEED = 2468, RANDOM_PAIRS = 400, FIELD_UNITS = 6, MAX_HALF_UNITS = 2, MIN_HALF_UNITS = 0.1, MAX_RADIUS_UNITS = 1.5;
const ORACLE_SAMPLES = 4000, GOLDEN_STEPS = 120, ORACLE_TOLERANCE_UNITS = 1e-9, BOUNDARY_SLACK_UNITS = 1e-6;
const GOLDEN_RATIO = (Math.sqrt(5) - 1) / 2;
const EDGE_GAP_UNITS = 0.3, CORNER_GAP_UNITS = 0.2;
const TURN_LENGTH = Math.hypot(0.2, -0.4, 0.3, 0.8);
const TURN = Vec4.alloc(0.2 / TURN_LENGTH, -0.4 / TURN_LENGTH, 0.3 / TURN_LENGTH, 0.8 / TURN_LENGTH);

function capsuleAnd(other: (records: ShapeRecords) => void, x: number, y: number, z: number, ax: number, ay: number, az: number, half: number, radius: number): ShapeRecords {
    const records = new ShapeRecords(SHAPES), length = Math.hypot(ax, ay, az);
    setCapsule(records, CAPSULE, x, y, z, ax / length, ay / length, az / length, half, radius);
    other(records);
    return records;
}

function bothWays(records: ShapeRecords): boolean {
    const forward = shapesOverlap(records, CAPSULE, records, OTHER), backward = shapesOverlap(records, OTHER, records, CAPSULE);
    expect(backward).toBe(forward);
    return forward;
}

function boxGapAt(records: ShapeRecords, box: number, x: number, y: number, z: number): number {
    const boxes = records.boxes, offset = box * BOX_STRIDE;
    const rx = x - boxes[offset + BOX_CENTRE_X], ry = y - boxes[offset + BOX_CENTRE_Y], rz = z - boxes[offset + BOX_CENTRE_Z];
    let sum = 0;
    for (let k = 0; k < BOX_AXES; k++) {
        const along = alongAxis(boxes, axisOffset(offset, k), rx, ry, rz), half = halfExtent(boxes, offset, k);
        const gap = Math.max(Math.abs(along) - half, 0);
        sum += gap * gap;
    }
    return Math.sqrt(sum);
}

function oracleSegmentBoxGap(records: ShapeRecords, centre: number[], axis: number[], half: number, box: number): number {
    const gapAt = (s: number) => boxGapAt(records, box, centre[0] + axis[0] * s, centre[1] + axis[1] * s, centre[2] + axis[2] * s);
    let best = -half, bestGap = gapAt(-half);
    for (let k = 1; k <= ORACLE_SAMPLES; k++) {
        const s = -half + 2 * half * k / ORACLE_SAMPLES, gap = gapAt(s);
        if (gap < bestGap) {
            bestGap = gap;
            best = s;
        }
    }
    const step = 2 * half / ORACLE_SAMPLES;
    let low = Math.max(-half, best - step), high = Math.min(half, best + step);
    for (let k = 0; k < GOLDEN_STEPS; k++) {
        const left = high - GOLDEN_RATIO * (high - low), right = low + GOLDEN_RATIO * (high - low);
        if (gapAt(left) <= gapAt(right)) high = right;
        else low = left;
    }
    return Math.min(bestGap, gapAt((low + high) / 2));
}

describe("capsule overlaps", () => {
    test("a sphere touching the capsule's side or cap overlaps it, and one a hair further away does not", () => {
        const side = (scale: number) => capsuleAnd(records => records.setSphere(OTHER, 0.3, 1.25 * scale, 0, 0.75), 0, 0, 0, 1, 0, 0, 1, 0.5);
        expect([bothWays(side(JUST_OUTSIDE)), bothWays(side(JUST_INSIDE))]).toEqual([true, false]);
        const cap = (scale: number) => capsuleAnd(records => records.setSphere(OTHER, 1 + 1.5 * scale, 0, 0, 1), 0, 0, 0, 1, 0, 0, 1, 0.5);
        expect([bothWays(cap(JUST_OUTSIDE)), bothWays(cap(JUST_INSIDE))]).toEqual([true, false]);
    });

    test("a sphere inside the capsule's bounds but off its rounded end does not overlap it", () => {
        const corner = capsuleAnd(records => records.setSphere(OTHER, 1.45, 0.45, 0, 0.05), 0, 0, 0, 1, 0, 0, 1, 0.5);
        expect(bothWays(corner)).toBe(false);
    });

    test("crossing, parallel, end-to-end and skew capsules overlap exactly when their segments come within the summed radii", () => {
        const pair = (place: (records: ShapeRecords, scale: number) => void) => (scale: number) => {
            const records = capsuleAnd(() => undefined, 0, 0, 0, 1, 0, 0, 1, 0.5);
            place(records, scale);
            return bothWays(records);
        };
        const crossing = pair((records, scale) => setCapsule(records, OTHER, 0.2, scale, 0, 0, 0, 1, 2, 0.5));
        const parallel = pair((records, scale) => setCapsule(records, OTHER, 0.7, 0.7 * scale, 0, 1, 0, 0, 1, 0.2));
        const endToEnd = pair((records, scale) => setCapsule(records, OTHER, 1 + 1.25 * scale + 2, 0, 0, -1, 0, 0, 2, 0.75));
        const skewOffset = 0.75 / Math.SQRT2;
        const skew = pair((records, scale) => setCapsule(records, OTHER, 0.3, skewOffset * scale, -skewOffset * scale, 0, Math.SQRT1_2, Math.SQRT1_2, 2, 0.25));
        for (const touching of [crossing, parallel, endToEnd, skew]) expect([touching(JUST_OUTSIDE), touching(JUST_INSIDE)]).toEqual([true, false]);
    });

    test("a capsule beside a box edge overlaps it only once its radius reaches the edge, for AABB and turned boxes alike", () => {
        const gap = EDGE_GAP_UNITS * Math.SQRT2;
        const aabb = (scale: number) => capsuleAnd(records => records.setAabb(OTHER, -1, -1, -1, 1, 1, 1),
            1 + EDGE_GAP_UNITS, 1 + EDGE_GAP_UNITS, 0, 0, 0, 1, 5, gap * scale);
        expect([bothWays(aabb(JUST_INSIDE)), bothWays(aabb(JUST_OUTSIDE))]).toEqual([true, false]);
        const turned = (scale: number) => {
            const records = new ShapeRecords(SHAPES);
            records.setRotatedBox(OTHER, Vec3.alloc(2, -1, 3), Vec3.alloc(1, 1, 1), TURN);
            const centre = worldPoint(records, OTHER, [1 + EDGE_GAP_UNITS, 1 + EDGE_GAP_UNITS, 0]), axis = worldDirection(records, OTHER, [0, 0, 1]);
            setCapsule(records, CAPSULE, centre[0], centre[1], centre[2], axis[0], axis[1], axis[2], 5, gap * scale);
            return bothWays(records);
        };
        expect([turned(ROTATED_JUST_INSIDE), turned(ROTATED_JUST_OUTSIDE)]).toEqual([true, false]);
    });

    test("a capsule passing a box corner diagonally overlaps it only once its radius reaches the corner", () => {
        const gap = CORNER_GAP_UNITS * Math.sqrt(3);
        const corner = (scale: number) => capsuleAnd(records => records.setAabb(OTHER, -1, -1, -1, 1, 1, 1),
            1 + CORNER_GAP_UNITS, 1 + CORNER_GAP_UNITS, 1 + CORNER_GAP_UNITS, 1, -1, 0, 3, gap * scale);
        expect([bothWays(corner(JUST_INSIDE)), bothWays(corner(JUST_OUTSIDE))]).toEqual([true, false]);
    });

    test("a capsule whose segment pierces a box overlaps it, whatever its radius", () => {
        expect(bothWays(capsuleAnd(records => records.setAabb(OTHER, -1, -1, -1, 1, 1, 1), 0, 0, 3, 0, 0, 1, 2.5, 0))).toBe(true);
        expect(bothWays(capsuleAnd(records => records.setAabb(OTHER, -1, -1, -1, 1, 1, 1), 0, 0, 0, 1, 1, 1, 0.1, 0))).toBe(true);
    });

    test("the segment-to-box distance matches a brute-force minimum for random capsules and turned boxes", () => {
        const random = new Mulberry32Random(SEED), inBox = new SegmentInBox();
        let compared = 0, overlapping = 0;
        for (let k = 0; k < RANDOM_PAIRS; k++) {
            const records = new ShapeRecords(SHAPES), coordinate = () => (random.next() - 0.5) * FIELD_UNITS;
            const halfOf = () => MIN_HALF_UNITS + random.next() * (MAX_HALF_UNITS - MIN_HALF_UNITS);
            const q = [random.next() - 0.5, random.next() - 0.5, random.next() - 0.5, random.next() - 0.5], length = Math.hypot(...q);
            records.setRotatedBox(OTHER, Vec3.alloc(coordinate(), coordinate(), coordinate()), Vec3.alloc(halfOf(), halfOf(), halfOf()),
                Vec4.alloc(q[0] / length, q[1] / length, q[2] / length, q[3] / length));
            const centre = [coordinate(), coordinate(), coordinate()], raw = [random.next() - 0.5, random.next() - 0.5, random.next() - 0.5];
            const axis = raw.map(value => value / Math.hypot(...raw)), half = random.next() < 0.1 ? 0 : halfOf(), radius = random.next() * MAX_RADIUS_UNITS;
            setCapsule(records, CAPSULE, centre[0], centre[1], centre[2], axis[0], axis[1], axis[2], half, radius);
            inBox.load(records.boxes, CAPSULE * BOX_STRIDE, records.boxes, OTHER * BOX_STRIDE);
            const exact = Math.sqrt(inBox.gapSquaredAt(inBox.closestParameter(half))), oracle = oracleSegmentBoxGap(records, centre, axis, half, OTHER);
            expect(exact).toBeLessThan(oracle + ORACLE_TOLERANCE_UNITS);
            expect(oracle).toBeLessThan(exact + ORACLE_TOLERANCE_UNITS);
            if (Math.abs(oracle - radius) < BOUNDARY_SLACK_UNITS) continue;
            compared++;
            const overlaps = bothWays(records);
            if (overlaps) overlapping++;
            expect(overlaps).toBe(oracle <= radius);
        }
        expect(compared).toBeGreaterThan(RANDOM_PAIRS * 0.9);
        expect([overlapping > 0, overlapping < compared]).toEqual([true, true]);
    });
});

function worldPoint(records: ShapeRecords, box: number, local: readonly number[]): number[] {
    const boxes = records.boxes, offset = box * BOX_STRIDE, centre = [boxes[offset + BOX_CENTRE_X], boxes[offset + BOX_CENTRE_Y], boxes[offset + BOX_CENTRE_Z]];
    const direction = worldDirection(records, box, local);
    return centre.map((value, k) => value + direction[k]);
}

function worldDirection(records: ShapeRecords, box: number, local: readonly number[]): number[] {
    const boxes = records.boxes, offset = box * BOX_STRIDE, out = [0, 0, 0];
    for (let k = 0; k < BOX_AXES; k++) {
        const start = axisOffset(offset, k);
        for (let c = 0; c < BOX_AXES; c++) out[c] += boxes[start + c] * local[k];
    }
    return out;
}
