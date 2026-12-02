import {describe, expect, test} from "../../testing/harness";
import {Mulberry32Random} from "../../math/randomSource";
import {ShapeRecords} from "../shapeRecords";
import {setCapsule} from "./capsule";
import {capsuleCastDistance, writeCapsuleCastContact} from "./capsuleCasts";
import {NO_HIT, sphereDistance} from "./rayCasts";
import {CONTACT_FLOATS, CONTACT_NORMAL_X, CONTACT_POINT_X} from "./rayContacts";

const ONE = 1, FIRST = 0;
const RAY = 0;
const CLOSE_DIGITS = 9;
const RADIUS_UNITS = 0.5, HALF_UNITS = 1;
const CAST_RADIUS_UNITS = 0.25;
const SEED = 1357, RANDOM_CASTS = 600, FIELD_UNITS = 8, LIMIT_UNITS = 20, MAX_HALF_UNITS = 2, MAX_RADIUS_UNITS = 1.2, MAX_CAST_RADIUS_UNITS = 0.8;
const ORACLE_STEPS = 4000, BISECTION_STEPS = 80, ORACLE_TOLERANCE_UNITS = 1e-7, GRAZE_UNITS = 1e-6;
const MIN_HIT_SHARE = 0.2;

interface Ray {
    readonly origin: number[];
    readonly direction: number[];
}

function capsule(x: number, y: number, z: number, ax: number, ay: number, az: number, half: number, radius: number): ShapeRecords {
    const records = new ShapeRecords(ONE), length = Math.hypot(ax, ay, az);
    setCapsule(records, FIRST, x, y, z, ax / length, ay / length, az / length, half, radius);
    return records;
}

function unit(direction: readonly number[]): number[] {
    const length = Math.hypot(...direction);
    return direction.map(value => value / length);
}

function distanceOf(records: ShapeRecords, ray: Ray, castRadius: number, limit: number = LIMIT_UNITS): number {
    const [ox, oy, oz] = ray.origin, [dx, dy, dz] = unit(ray.direction);
    return capsuleCastDistance(records, FIRST, ox, oy, oz, dx, dy, dz, castRadius, limit);
}

function contactOf(records: ShapeRecords, ray: Ray, castRadius: number, distance: number): number[][] {
    const [ox, oy, oz] = ray.origin, [dx, dy, dz] = unit(ray.direction), out = new Float64Array(CONTACT_FLOATS);
    writeCapsuleCastContact(records, FIRST, ox, oy, oz, dx, dy, dz, castRadius, distance, out);
    return [Array.from(out.subarray(CONTACT_POINT_X, CONTACT_POINT_X + 3)), Array.from(out.subarray(CONTACT_NORMAL_X, CONTACT_NORMAL_X + 3))];
}

function expectClose(actual: readonly number[], expected: readonly number[]): void {
    expect(actual.length).toBe(expected.length);
    actual.forEach((value, k) => expect(value).toBeCloseTo(expected[k], CLOSE_DIGITS));
}

function segmentGap(centre: readonly number[], axis: readonly number[], half: number, point: readonly number[]): number {
    const along = Math.max(-half, Math.min(half, (point[0] - centre[0]) * axis[0] + (point[1] - centre[1]) * axis[1] + (point[2] - centre[2]) * axis[2]));
    return Math.hypot(point[0] - centre[0] - axis[0] * along, point[1] - centre[1] - axis[1] * along, point[2] - centre[2] - axis[2] * along);
}

function oracleDistance(centre: readonly number[], axis: readonly number[], half: number, reach: number, ray: Ray, limit: number): number {
    const direction = unit(ray.direction);
    const gapAt = (s: number) => segmentGap(centre, axis, half, ray.origin.map((value, k) => value + direction[k] * s)) - reach;
    if (gapAt(0) <= 0) return 0;
    let previous = 0;
    for (let k = 1; k <= ORACLE_STEPS; k++) {
        const s = limit * k / ORACLE_STEPS;
        if (gapAt(s) > 0) {
            previous = s;
            continue;
        }
        let low = previous, high = s;
        for (let step = 0; step < BISECTION_STEPS; step++) {
            const middle = (low + high) / 2;
            if (gapAt(middle) > 0) low = middle;
            else high = middle;
        }
        return high;
    }
    return NO_HIT;
}

describe("capsuleCastDistance", () => {
    const lying = capsule(0, 0, 0, 1, 0, 0, HALF_UNITS, RADIUS_UNITS);

    test("a ray down onto the side stops at the radius, with the side's outward normal", () => {
        const ray = {origin: [0.3, 5, 0], direction: [0, -1, 0]};
        expect(distanceOf(lying, ray, RAY)).toBeCloseTo(4.5, CLOSE_DIGITS);
        const [point, normal] = contactOf(lying, ray, RAY, 4.5);
        expectClose(point, [0.3, 0.5, 0]);
        expectClose(normal, [0, 1, 0]);
    });

    test("a sphere cast stops a cast radius earlier and reports the point on the capsule", () => {
        const ray = {origin: [-0.8, 5, 0], direction: [0, -1, 0]};
        const distance = distanceOf(lying, ray, CAST_RADIUS_UNITS);
        expect(distance).toBeCloseTo(4.25, CLOSE_DIGITS);
        const [point, normal] = contactOf(lying, ray, CAST_RADIUS_UNITS, distance);
        expectClose(point, [-0.8, 0.5, 0]);
        expectClose(normal, [0, 1, 0]);
    });

    test("a ray along the axis meets the rounded cap", () => {
        const ray = {origin: [5, 0, 0], direction: [-1, 0, 0]};
        expect(distanceOf(lying, ray, RAY)).toBeCloseTo(3.5, CLOSE_DIGITS);
        const [point, normal] = contactOf(lying, ray, RAY, 3.5);
        expectClose(point, [1.5, 0, 0]);
        expectClose(normal, [1, 0, 0]);
    });

    test("an oblique ray onto a cap reports the cap sphere's normal", () => {
        const ray = {origin: [3, 2, 0], direction: [-1, -1, 0]};
        const distance = distanceOf(lying, ray, CAST_RADIUS_UNITS), cap = [HALF_UNITS, 0, 0];
        expect(distance).toBeCloseTo(sphereDistance(3, 2, 0, -Math.SQRT1_2, -Math.SQRT1_2, 0, LIMIT_UNITS, cap[0], cap[1], cap[2], RADIUS_UNITS + CAST_RADIUS_UNITS), CLOSE_DIGITS);
        const [point, normal] = contactOf(lying, ray, CAST_RADIUS_UNITS, distance);
        const centre = [3 - Math.SQRT1_2 * distance, 2 - Math.SQRT1_2 * distance, 0], toCentre = unit(centre.map((value, k) => value - cap[k]));
        expectClose(normal, toCentre);
        expectClose(point, cap.map((value, k) => value + toCentre[k] * RADIUS_UNITS));
    });

    test("a cast starting inside the capsule, or within the cast radius of it, is at distance zero", () => {
        expect(distanceOf(lying, {origin: [0.9, 0.2, 0.1], direction: [0, 1, 0]}, RAY)).toBe(0);
        expect(distanceOf(lying, {origin: [0, 0.7, 0], direction: [0, 1, 0]}, CAST_RADIUS_UNITS)).toBe(0);
    });

    test("rays that pass by, run parallel outside, point away or stop short miss", () => {
        expect(distanceOf(lying, {origin: [0, 5, 0], direction: [1, 0, 0]}, RAY)).toBe(NO_HIT);
        expect(distanceOf(lying, {origin: [-5, 0.6, 0], direction: [1, 0, 0]}, RAY)).toBe(NO_HIT);
        expect(distanceOf(lying, {origin: [0, 3, 0], direction: [0, 1, 0]}, RAY)).toBe(NO_HIT);
        expect(distanceOf(lying, {origin: [5, 0, 0], direction: [1, 0, 0]}, RAY)).toBe(NO_HIT);
        expect(distanceOf(lying, {origin: [0, 5, 0], direction: [0, -1, 0]}, RAY, 4.4)).toBe(NO_HIT);
        expect(distanceOf(lying, {origin: [0, 5, 0], direction: [0, -1, 0]}, RAY, 4.5)).toBeCloseTo(4.5, CLOSE_DIGITS);
    });

    test("a capsule with no segment casts like a sphere", () => {
        const ball = capsule(1, 2, 3, 0, 1, 0, 0, RADIUS_UNITS), ray = {origin: [-4, 0, 1], direction: [5, 2, 2]}, [dx, dy, dz] = unit(ray.direction);
        expect(distanceOf(ball, ray, CAST_RADIUS_UNITS)).toBeCloseTo(sphereDistance(-4, 0, 1, dx, dy, dz, LIMIT_UNITS, 1, 2, 3, RADIUS_UNITS + CAST_RADIUS_UNITS), CLOSE_DIGITS);
    });

    test("random casts match a bisection oracle, and their hit points lie on the capsule surface", () => {
        const random = new Mulberry32Random(SEED), coordinate = () => (random.next() - 0.5) * FIELD_UNITS;
        let hits = 0, compared = 0;
        for (let k = 0; k < RANDOM_CASTS; k++) {
            const centre = [coordinate(), coordinate(), coordinate()], axis = unit([random.next() - 0.5, random.next() - 0.5, random.next() - 0.5]);
            const half = random.next() * MAX_HALF_UNITS, radius = random.next() * MAX_RADIUS_UNITS, castRadius = random.next() < 0.5 ? RAY : random.next() * MAX_CAST_RADIUS_UNITS;
            const records = capsule(centre[0], centre[1], centre[2], axis[0], axis[1], axis[2], half, radius);
            const origin = [coordinate(), coordinate(), coordinate()], aim = centre.map((value, c) => value + (random.next() - 0.5) * 2 * (half + radius) - origin[c]);
            const ray = {origin, direction: aim};
            const distance = distanceOf(records, ray, castRadius), oracle = oracleDistance(centre, axis, half, radius + castRadius, ray, LIMIT_UNITS);
            const grazing = oracle !== NO_HIT && segmentGap(centre, axis, half, origin.map((value, c) => value + unit(aim)[c] * (oracle + GRAZE_UNITS))) - radius - castRadius > -GRAZE_UNITS * GRAZE_UNITS;
            if (grazing && (distance === NO_HIT) !== (oracle === NO_HIT)) continue;
            compared++;
            expect(distance === NO_HIT).toBe(oracle === NO_HIT);
            if (distance === NO_HIT || distance === 0) continue;
            hits++;
            expect(Math.abs(distance - oracle)).toBeLessThan(ORACLE_TOLERANCE_UNITS);
            const [point, normal] = contactOf(records, ray, castRadius, distance);
            expect(segmentGap(centre, axis, half, point)).toBeCloseTo(radius, CLOSE_DIGITS);
            const castCentre = origin.map((value, c) => value + unit(aim)[c] * distance);
            expectClose(castCentre, point.map((value, c) => value + normal[c] * castRadius));
        }
        expect(compared).toBeGreaterThan(RANDOM_CASTS * 0.95);
        expect(hits).toBeGreaterThan(RANDOM_CASTS * MIN_HIT_SHARE);
    });
});
