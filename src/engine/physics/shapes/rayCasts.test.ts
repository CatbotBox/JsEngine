import {describe, expect, test} from "../../testing/harness";
import {AABB_STRIDE} from "../../datatypes/aabb";
import {MAT4_FLOATS} from "../../math/mat4Layout";
import {Mulberry32Random} from "../../math/randomSource";
import {LocalToWorld} from "../../translation/localToWorld";
import {shapesOverlap} from "../shapeOverlap";
import {SHAPE_AABB, SHAPE_SPHERE, ShapeRecords} from "../shapeRecords";
import {AXIS_X, AXIS_Y, AXIS_Z, BOX_AXIS_0, BOX_AXIS_1, BOX_AXIS_2, BOX_CENTRE_X, BOX_CENTRE_Y, BOX_CENTRE_Z, BOX_HALF_0, BOX_HALF_1, BOX_HALF_2, BOX_STRIDE} from "./box";
import {NO_HIT, rayAabbDistance, rayBoxDistance, slabEntry, sphereCastAabbDistance, sphereCastBoxDistance, sphereDistance} from "./rayCasts";
import {
    CONTACT_FLOATS,
    CONTACT_NORMAL_X,
    CONTACT_NORMAL_Y,
    CONTACT_NORMAL_Z,
    CONTACT_POINT_X,
    CONTACT_POINT_Y,
    CONTACT_POINT_Z,
    writeRayAabbContact,
    writeRayBoxContact,
    writeSphereCastAabbContact,
    writeSphereCastBoxContact,
    writeSphereContact,
} from "./rayContacts";

const TARGET = 0, PROBE = 1, RECORDS = 2;
const START = 0;
const RAY = 0;
const RAYS = true, SPHERE_CASTS = false;
const CLOSE_DIGITS = 9, FLOAT32_MATRIX_DIGITS = 6;
const UNIT_SCALE = 1;
const JUST_SHORT_UNITS = 1e-9;
const NO_TURN_RAD = 0, EIGHTH_TURN_RAD = Math.PI / 4, TWELFTH_TURN_RAD = Math.PI / 6;
const ORACLE_TRIALS = 900, ORACLE_SEED = 20261128, ORACLE_LIMIT_UNITS = 9, ORACLE_SAMPLES = 1800, BISECTION_STEPS = 80;
const ORACLE_TOLERANCE_UNITS = 1e-9, GRAZE_SLACK_UNITS = 1e-9, MAX_GRAZE_SHARE = 0.02, MIN_HIT_SHARE = 0.25;
const FIELD_UNITS = 3, MIN_SIZE_UNITS = 0.2, MAX_SIZE_UNITS = 1.6, MAX_SCALE = 2.5, MIN_SCALE = 0.4, MAX_CAST_RADIUS_UNITS = 1.2;
const AIMED_SHARE = 0.6, AIM_JITTER_UNITS = 1.5;

interface Cast {
    readonly ox: number;
    readonly oy: number;
    readonly oz: number;
    readonly dx: number;
    readonly dy: number;
    readonly dz: number;
    readonly radius: number;
    readonly limit: number;
}

type ShapeWriter = (records: ShapeRecords, index: number, random: Mulberry32Random) => void;

function castOf(ox: number, oy: number, oz: number, x: number, y: number, z: number, radius: number = RAY, limit: number = Infinity): Cast {
    const length = Math.hypot(x, y, z);
    return {ox, oy, oz, dx: x / length, dy: y / length, dz: z / length, radius, limit};
}

function turnedBox(records: ShapeRecords, index: number, x: number, y: number, z: number, axisX: number, axisY: number, axisZ: number, angle: number,
                   scaleX: number, scaleY: number, scaleZ: number, halfX: number, halfY: number, halfZ: number): void {
    const matrix = new Float32Array(MAT4_FLOATS), length = Math.hypot(axisX, axisY, axisZ), s = Math.sin(angle / 2) / length;
    LocalToWorld.fromTRSAt(matrix, START, x, y, z, axisX * s, axisY * s, axisZ * s, Math.cos(angle / 2), scaleX, scaleY, scaleZ);
    records.setBoxFromMatrix(index, matrix, START, halfX, halfY, halfZ);
}

function distanceOf(records: ShapeRecords, index: number, cast: Cast): number {
    const {ox, oy, oz, dx, dy, dz, radius, limit} = cast, kind = records.kind[index];
    if (kind === SHAPE_SPHERE) {
        const o = index * BOX_STRIDE, b = records.boxes;
        return sphereDistance(ox, oy, oz, dx, dy, dz, limit, b[o + BOX_CENTRE_X], b[o + BOX_CENTRE_Y], b[o + BOX_CENTRE_Z], records.radius[index] + radius);
    }
    if (kind === SHAPE_AABB) {
        return radius === RAY ? rayAabbDistance(ox, oy, oz, dx, dy, dz, limit, records.bounds, index * AABB_STRIDE)
            : sphereCastAabbDistance(ox, oy, oz, dx, dy, dz, radius, limit, records.bounds, index * AABB_STRIDE);
    }
    return radius === RAY ? rayBoxDistance(ox, oy, oz, dx, dy, dz, limit, records.boxes, index * BOX_STRIDE)
        : sphereCastBoxDistance(ox, oy, oz, dx, dy, dz, radius, limit, records.boxes, index * BOX_STRIDE);
}

function contactOf(records: ShapeRecords, index: number, cast: Cast, distance: number): Float64Array {
    const {ox, oy, oz, dx, dy, dz, radius} = cast, kind = records.kind[index], out = new Float64Array(CONTACT_FLOATS);
    if (kind === SHAPE_SPHERE) {
        const o = index * BOX_STRIDE, b = records.boxes;
        writeSphereContact(ox, oy, oz, dx, dy, dz, distance, b[o + BOX_CENTRE_X], b[o + BOX_CENTRE_Y], b[o + BOX_CENTRE_Z], records.radius[index], out);
    } else if (kind === SHAPE_AABB) {
        if (radius === RAY) writeRayAabbContact(ox, oy, oz, dx, dy, dz, distance, records.bounds, index * AABB_STRIDE, out);
        else writeSphereCastAabbContact(ox, oy, oz, dx, dy, dz, radius, distance, records.bounds, index * AABB_STRIDE, out);
    } else {
        if (radius === RAY) writeRayBoxContact(ox, oy, oz, dx, dy, dz, distance, records.boxes, index * BOX_STRIDE, out);
        else writeSphereCastBoxContact(ox, oy, oz, dx, dy, dz, radius, distance, records.boxes, index * BOX_STRIDE, out);
    }
    return out;
}

function expectContact(contact: Float64Array, point: readonly number[], normal: readonly number[], digits: number = CLOSE_DIGITS): void {
    expect(contact[CONTACT_POINT_X]).toBeCloseTo(point[0], digits);
    expect(contact[CONTACT_POINT_Y]).toBeCloseTo(point[1], digits);
    expect(contact[CONTACT_POINT_Z]).toBeCloseTo(point[2], digits);
    expect(contact[CONTACT_NORMAL_X]).toBeCloseTo(normal[0], digits);
    expect(contact[CONTACT_NORMAL_Y]).toBeCloseTo(normal[1], digits);
    expect(contact[CONTACT_NORMAL_Z]).toBeCloseTo(normal[2], digits);
}

function overlapsAt(records: ShapeRecords, index: number, cast: Cast, distance: number, radius: number = cast.radius): boolean {
    records.setSphere(PROBE, cast.ox + cast.dx * distance, cast.oy + cast.dy * distance, cast.oz + cast.dz * distance, radius);
    return shapesOverlap(records, index, records, PROBE);
}

function referenceDistance(records: ShapeRecords, index: number, cast: Cast): number {
    if (overlapsAt(records, index, cast, 0)) return 0;
    let outside = 0;
    for (let sample = 1; sample <= ORACLE_SAMPLES; sample++) {
        const distance = cast.limit * sample / ORACLE_SAMPLES;
        if (!overlapsAt(records, index, cast, distance)) {
            outside = distance;
            continue;
        }
        let inside = distance;
        for (let step = 0; step < BISECTION_STEPS; step++) {
            const middle = (outside + inside) / 2;
            if (overlapsAt(records, index, cast, middle)) inside = middle;
            else outside = middle;
        }
        return inside;
    }
    return NO_HIT;
}

function localCoordinates(box: Float64Array, offset: number, x: number, y: number, z: number): number[] {
    const rx = x - box[offset + BOX_CENTRE_X], ry = y - box[offset + BOX_CENTRE_Y], rz = z - box[offset + BOX_CENTRE_Z];
    return [BOX_AXIS_0, BOX_AXIS_1, BOX_AXIS_2].map(axis => box[offset + axis + AXIS_X] * rx + box[offset + axis + AXIS_Y] * ry + box[offset + axis + AXIS_Z] * rz);
}

function surfaceGapOf(records: ShapeRecords, index: number, x: number, y: number, z: number): number {
    const kind = records.kind[index];
    if (kind === SHAPE_SPHERE) {
        const o = index * BOX_STRIDE, b = records.boxes;
        return Math.hypot(x - b[o + BOX_CENTRE_X], y - b[o + BOX_CENTRE_Y], z - b[o + BOX_CENTRE_Z]) - records.radius[index];
    }
    if (kind === SHAPE_AABB) {
        const o = index * AABB_STRIDE, b = records.bounds, point = [x, y, z];
        return Math.max(...point.map((value, axis) => Math.abs(value - (b[o + axis] + b[o + 3 + axis]) / 2) - (b[o + 3 + axis] - b[o + axis]) / 2));
    }
    const o = index * BOX_STRIDE, local = localCoordinates(records.boxes, o, x, y, z), halves = [BOX_HALF_0, BOX_HALF_1, BOX_HALF_2];
    return Math.max(...local.map((value, axis) => Math.abs(value) - records.boxes[o + halves[axis]]));
}

function contactProblems(records: ShapeRecords, index: number, cast: Cast, distance: number): string[] {
    const contact = contactOf(records, index, cast, distance), problems: string[] = [];
    const px = contact[CONTACT_POINT_X], py = contact[CONTACT_POINT_Y], pz = contact[CONTACT_POINT_Z];
    const nx = contact[CONTACT_NORMAL_X], ny = contact[CONTACT_NORMAL_Y], nz = contact[CONTACT_NORMAL_Z];
    const cx = cast.ox + cast.dx * distance, cy = cast.oy + cast.dy * distance, cz = cast.oz + cast.dz * distance;
    if (Math.abs(Math.hypot(nx, ny, nz) - 1) > ORACLE_TOLERANCE_UNITS) problems.push(`normal length ${Math.hypot(nx, ny, nz)}`);
    if (Math.abs(surfaceGapOf(records, index, px, py, pz)) > ORACLE_TOLERANCE_UNITS) problems.push(`point off the surface by ${surfaceGapOf(records, index, px, py, pz)}`);
    if (Math.abs(Math.hypot(cx - px, cy - py, cz - pz) - cast.radius) > ORACLE_TOLERANCE_UNITS) problems.push("point not where the moving sphere touches");
    const outward = surfaceGapOf(records, index, px + nx * GRAZE_SLACK_UNITS * 10, py + ny * GRAZE_SLACK_UNITS * 10, pz + nz * GRAZE_SLACK_UNITS * 10);
    if (outward <= 0) problems.push("normal points inward");
    if (cast.radius > 0) {
        const along = ((cx - px) * nx + (cy - py) * ny + (cz - pz) * nz) / cast.radius;
        if (Math.abs(along - 1) > ORACLE_TOLERANCE_UNITS * 10) problems.push(`normal not toward the cast centre (${along})`);
    } else if (nx * cast.dx + ny * cast.dy + nz * cast.dz > 0) problems.push("ray normal faces along the ray");
    return problems;
}

const randomSphere: ShapeWriter = (records, index, random) => {
    records.setSphere(index, (random.next() - 0.5) * FIELD_UNITS, (random.next() - 0.5) * FIELD_UNITS, (random.next() - 0.5) * FIELD_UNITS,
        MIN_SIZE_UNITS + random.next() * MAX_SIZE_UNITS);
};

const randomAabb: ShapeWriter = (records, index, random) => {
    const x = (random.next() - 0.5) * FIELD_UNITS, y = (random.next() - 0.5) * FIELD_UNITS, z = (random.next() - 0.5) * FIELD_UNITS;
    const hx = MIN_SIZE_UNITS + random.next() * MAX_SIZE_UNITS, hy = MIN_SIZE_UNITS + random.next() * MAX_SIZE_UNITS, hz = MIN_SIZE_UNITS + random.next() * MAX_SIZE_UNITS;
    records.setAabb(index, x - hx, y - hy, z - hz, x + hx, y + hy, z + hz);
};

const randomBox: ShapeWriter = (records, index, random) => {
    const scale = () => MIN_SCALE + random.next() * (MAX_SCALE - MIN_SCALE), half = () => MIN_SIZE_UNITS / 2 + random.next() * MAX_SIZE_UNITS / 2;
    turnedBox(records, index, (random.next() - 0.5) * FIELD_UNITS, (random.next() - 0.5) * FIELD_UNITS, (random.next() - 0.5) * FIELD_UNITS,
        random.next() - 0.5, random.next() - 0.5, random.next() - 0.5, random.next() * Math.PI * 2, scale(), scale(), scale(), half(), half(), half());
};

function randomCast(records: ShapeRecords, random: Mulberry32Random, rays: boolean): Cast {
    const far = FIELD_UNITS * 2, ox = (random.next() - 0.5) * far * 2, oy = (random.next() - 0.5) * far * 2, oz = (random.next() - 0.5) * far * 2;
    const aimed = random.next() < AIMED_SHARE, centre = records.bounds;
    const tx = aimed ? (centre[0] + centre[3]) / 2 + (random.next() - 0.5) * AIM_JITTER_UNITS : random.next() - 0.5;
    const ty = aimed ? (centre[1] + centre[4]) / 2 + (random.next() - 0.5) * AIM_JITTER_UNITS : random.next() - 0.5;
    const tz = aimed ? (centre[2] + centre[5]) / 2 + (random.next() - 0.5) * AIM_JITTER_UNITS : random.next() - 0.5;
    const radius = rays ? RAY : random.next() * MAX_CAST_RADIUS_UNITS;
    return aimed ? castOf(ox, oy, oz, tx - ox, ty - oy, tz - oz, radius, ORACLE_LIMIT_UNITS * 2) : castOf(ox, oy, oz, tx, ty, tz, radius, ORACLE_LIMIT_UNITS * 2);
}

function oracleFindings(writer: ShapeWriter, rays: boolean, seed: number): {failures: string[], hits: number, grazes: number} {
    const random = new Mulberry32Random(seed), records = new ShapeRecords(RECORDS), failures: string[] = [];
    let hits = 0, grazes = 0;
    for (let trial = 0; trial < ORACLE_TRIALS; trial++) {
        writer(records, TARGET, random);
        const cast = randomCast(records, random, rays);
        const exact = distanceOf(records, TARGET, cast), reference = referenceDistance(records, TARGET, cast);
        const where = `trial ${trial}: exact ${exact}, reference ${reference}`;
        if (exact === NO_HIT) {
            if (reference !== NO_HIT) failures.push(`${where}: missed`);
            continue;
        }
        hits++;
        const touching = overlapsAt(records, TARGET, cast, exact, cast.radius + GRAZE_SLACK_UNITS);
        if (reference === NO_HIT || exact < reference - ORACLE_TOLERANCE_UNITS) {
            if (touching) grazes++;
            else failures.push(`${where}: reported a hit where the shapes do not touch`);
        } else if (Math.abs(exact - reference) > ORACLE_TOLERANCE_UNITS) failures.push(`${where}: distances disagree`);
        if (exact > 0) failures.push(...contactProblems(records, TARGET, cast, exact).map(problem => `${where}: ${problem}`));
    }
    return {failures, hits, grazes};
}

describe("slabEntry", () => {
    test("axis-parallel directions take no division by zero, and Infinity limits stay finite", () => {
        expect(slabEntry(0, 0.5, 0.5, 1, 0, 0, 2, 0, 0, 3, 1, 1, Infinity)).toBe(2);
        expect(slabEntry(0, 0, 0, 1, 0, 0, 2, 0, 0, 3, 1, 1, Infinity)).toBe(2);
        expect(slabEntry(0, 1, 1, 1, 0, 0, 2, 0, 0, 3, 1, 1, Infinity)).toBe(2);
        expect(slabEntry(0, 1.5, 0, 1, 0, 0, 2, 0, 0, 3, 1, 1, Infinity)).toBe(NO_HIT);
        expect(slabEntry(0, 0, 0, 0, 0, -1, -1, -1, -9, 1, 1, -4, Infinity)).toBe(4);
        expect(slabEntry(0, 0, 0, 0, 1e-320, 0, -1, 2, -1, 1, 3, 1, Infinity)).toBe(NO_HIT);
    });

    test("the limit is inclusive", () => {
        expect(slabEntry(0, 0, 0, 1, 0, 0, 2, -1, -1, 3, 1, 1, 2)).toBe(2);
        expect(slabEntry(0, 0, 0, 1, 0, 0, 2, -1, -1, 3, 1, 1, 2 - JUST_SHORT_UNITS)).toBe(NO_HIT);
    });
});

describe("ray casts", () => {
    test("a ray hits a sphere at its near surface, with the outward normal there", () => {
        const records = new ShapeRecords(RECORDS), cast = castOf(0, 0, 0, 1, 0, 0);
        records.setSphere(TARGET, 5, 0, 0, 1);
        expect(distanceOf(records, TARGET, cast)).toBe(4);
        expectContact(contactOf(records, TARGET, cast, 4), [4, 0, 0], [-1, 0, 0]);
        const slanted = castOf(0, 0.6, 0, 1, 0, 0), along = 5 - Math.sqrt(1 - 0.36);
        expect(distanceOf(records, TARGET, slanted)).toBeCloseTo(along, CLOSE_DIGITS);
        expectContact(contactOf(records, TARGET, slanted, along), [along, 0.6, 0], [-0.8, 0.6, 0]);
    });

    test("a ray beside a sphere, or one that starts past it, misses", () => {
        const records = new ShapeRecords(RECORDS);
        records.setSphere(TARGET, 5, 0, 0, 1);
        expect(distanceOf(records, TARGET, castOf(0, 1.01, 0, 1, 0, 0))).toBe(NO_HIT);
        expect(distanceOf(records, TARGET, castOf(7, 0, 0, 1, 0, 0))).toBe(NO_HIT);
        expect(distanceOf(records, TARGET, castOf(0, 0, 0, -1, 0, 0))).toBe(NO_HIT);
    });

    test("a ray grazing a sphere touches it at the tangent point", () => {
        const records = new ShapeRecords(RECORDS), cast = castOf(0, 1, 0, 1, 0, 0);
        records.setSphere(TARGET, 5, 0, 0, 1);
        expect(distanceOf(records, TARGET, cast)).toBe(5);
        expectContact(contactOf(records, TARGET, cast, 5), [5, 1, 0], [0, 1, 0]);
    });

    test("a ray starting inside or on a shape hits at distance 0", () => {
        const records = new ShapeRecords(RECORDS);
        records.setSphere(TARGET, 5, 0, 0, 1);
        expect(distanceOf(records, TARGET, castOf(5.5, 0, 0, 1, 0, 0))).toBe(0);
        expect(distanceOf(records, TARGET, castOf(6, 0, 0, 1, 0, 0))).toBe(0);
        records.setAabb(TARGET, 4, -1, -1, 6, 1, 1);
        expect(distanceOf(records, TARGET, castOf(6, 1, 1, 1, 0, 0))).toBe(0);
        turnedBox(records, TARGET, 5, 0, 0, 0, 0, 1, EIGHTH_TURN_RAD, UNIT_SCALE, UNIT_SCALE, UNIT_SCALE, 1, 1, 1);
        expect(distanceOf(records, TARGET, castOf(5, 1.4, 0, 0, 1, 0))).toBe(0);
    });

    test("the limit is inclusive for every shape, and Infinity reaches anything ahead", () => {
        const records = new ShapeRecords(RECORDS);
        const writers: ((index: number) => void)[] = [
            index => records.setSphere(index, 5, 0, 0, 1),
            index => records.setAabb(index, 4, -1, -1, 6, 1, 1),
            index => turnedBox(records, index, 5, 0, 0, 0, 0, 1, NO_TURN_RAD, UNIT_SCALE, UNIT_SCALE, UNIT_SCALE, 1, 1, 1),
        ];
        for (const write of writers) {
            write(TARGET);
            expect(distanceOf(records, TARGET, castOf(0, 0, 0, 1, 0, 0, RAY, 4))).toBeCloseTo(4, CLOSE_DIGITS);
            expect(distanceOf(records, TARGET, castOf(0, 0, 0, 1, 0, 0, RAY, 4 - JUST_SHORT_UNITS))).toBe(NO_HIT);
            expect(distanceOf(records, TARGET, castOf(-1e12, 0, 0, 1, 0, 0, RAY, Infinity))).toBeCloseTo(1e12 + 4, 0);
            expect(distanceOf(records, TARGET, castOf(0, 0, 0, 1, 0, 0, 0.5, 3.5))).toBeCloseTo(3.5, CLOSE_DIGITS);
            expect(distanceOf(records, TARGET, castOf(0, 0, 0, 1, 0, 0, 0.5, 3.5 - JUST_SHORT_UNITS))).toBe(NO_HIT);
        }
    });

    test("an AABB is entered through the face the ray crosses last, along x, y or z", () => {
        const records = new ShapeRecords(RECORDS);
        records.setAabb(TARGET, 4, -1, -2, 6, 1, 2);
        const alongX = castOf(0, 0.5, 0.5, 1, 0, 0);
        expect(distanceOf(records, TARGET, alongX)).toBe(4);
        expectContact(contactOf(records, TARGET, alongX, 4), [4, 0.5, 0.5], [-1, 0, 0]);
        const downY = castOf(5, 10, 0, 0, -1, 0);
        expect(distanceOf(records, TARGET, downY)).toBe(9);
        expectContact(contactOf(records, TARGET, downY, 9), [5, 1, 0], [0, 1, 0]);
        const upZ = castOf(5, 0, -7, 0, 0, 3);
        expect(distanceOf(records, TARGET, upZ)).toBe(5);
        expectContact(contactOf(records, TARGET, upZ, 5), [5, 0, -2], [0, 0, -1]);
        const diagonal = castOf(0, -4, 0, 1, 1, 0), entry = 4 * Math.SQRT2;
        expect(distanceOf(records, TARGET, diagonal)).toBeCloseTo(entry, CLOSE_DIGITS);
        expectContact(contactOf(records, TARGET, diagonal, entry), [4, 0, 0], [-1, 0, 0]);
        expect(distanceOf(records, TARGET, castOf(0, 1.0001, 0, 1, 0, 0))).toBe(NO_HIT);
        expect(distanceOf(records, TARGET, castOf(0, 1, 0, 1, 0, 0))).toBe(4);
    });

    test("a ray meets a turned, non-uniformly scaled box on the face it enters", () => {
        const records = new ShapeRecords(RECORDS), cast = castOf(0, 0, 0, 1, 0, 0);
        turnedBox(records, TARGET, 5, 0, 0, 0, 0, 1, EIGHTH_TURN_RAD, 2, 1, 1, 0.5, 0.5, 0.5);
        const entry = 5 - 0.5 * Math.SQRT2;
        expect(distanceOf(records, TARGET, cast)).toBeCloseTo(entry, FLOAT32_MATRIX_DIGITS);
        expectContact(contactOf(records, TARGET, cast, entry), [entry, 0, 0], [-Math.SQRT1_2, Math.SQRT1_2, 0], FLOAT32_MATRIX_DIGITS);
        const fromAbove = castOf(5, 5, 0, 0, -1, 0), top = 5 - 0.5 * Math.SQRT2;
        expect(distanceOf(records, TARGET, fromAbove)).toBeCloseTo(top, FLOAT32_MATRIX_DIGITS);
        expectContact(contactOf(records, TARGET, fromAbove, top), [5, 0.5 * Math.SQRT2, 0], [-Math.SQRT1_2, Math.SQRT1_2, 0], FLOAT32_MATRIX_DIGITS);
        const tilted = castOf(5, 0, 5, 0, 0, -1);
        turnedBox(records, TARGET, 5, 0, 0, 1, 0, 0, TWELFTH_TURN_RAD, 1, 3, 0.5, 0.5, 0.5, 2);
        const ceiling = 5 - 1 / Math.cos(TWELFTH_TURN_RAD);
        expect(distanceOf(records, TARGET, tilted)).toBeCloseTo(ceiling, FLOAT32_MATRIX_DIGITS);
        expectContact(contactOf(records, TARGET, tilted, ceiling), [5, 0, 1 / Math.cos(TWELFTH_TURN_RAD)], [0, -Math.sin(TWELFTH_TURN_RAD), Math.cos(TWELFTH_TURN_RAD)], FLOAT32_MATRIX_DIGITS);
    });
});

describe("sphere casts", () => {
    test("a moving sphere touches a sphere where their surfaces meet", () => {
        const records = new ShapeRecords(RECORDS);
        records.setSphere(TARGET, 5, 0, 0, 1);
        const head = castOf(0, 0, 0, 1, 0, 0, 0.5);
        expect(distanceOf(records, TARGET, head)).toBe(3.5);
        expectContact(contactOf(records, TARGET, head, 3.5), [4, 0, 0], [-1, 0, 0]);
        const graze = castOf(0, 1.5, 0, 1, 0, 0, 0.5);
        expect(distanceOf(records, TARGET, graze)).toBe(5);
        expectContact(contactOf(records, TARGET, graze, 5), [5, 1, 0], [0, 1, 0]);
        expect(distanceOf(records, TARGET, castOf(0, 1.51, 0, 1, 0, 0, 0.5))).toBe(NO_HIT);
        expect(distanceOf(records, TARGET, castOf(5, 1.4, 0, 1, 0, 0, 0.5))).toBe(0);
    });

    test("a moving sphere meets an AABB on a face, an edge or a corner of the rounded box", () => {
        const records = new ShapeRecords(RECORDS);
        records.setAabb(TARGET, 4, -1, -1, 6, 1, 1);
        const face = castOf(0, 0, 0, 1, 0, 0, 0.5);
        expect(distanceOf(records, TARGET, face)).toBe(3.5);
        expectContact(contactOf(records, TARGET, face, 3.5), [4, 0, 0], [-1, 0, 0]);
        const edge = castOf(0, 1.25, 0, 1, 0, 0, 0.5), edgeEntry = 4 - Math.sqrt(0.25 - 0.0625);
        expect(distanceOf(records, TARGET, edge)).toBeCloseTo(edgeEntry, CLOSE_DIGITS);
        expectContact(contactOf(records, TARGET, edge, edgeEntry), [4, 1, 0], [(edgeEntry - 4) / 0.5, 0.5, 0]);
        const corner = castOf(0, 1.25, 1.25, 1, 0, 0, 0.5), cornerEntry = 4 - Math.sqrt(0.125);
        expect(distanceOf(records, TARGET, corner)).toBeCloseTo(cornerEntry, CLOSE_DIGITS);
        expectContact(contactOf(records, TARGET, corner, cornerEntry), [4, 1, 1], [-Math.SQRT1_2, 0.5, 0.5]);
        expect(distanceOf(records, TARGET, castOf(0, 1.45, 1.45, 1, 0, 0, 0.5))).toBe(NO_HIT);
        expect(distanceOf(records, TARGET, castOf(0, 1.5, 0, 1, 0, 0, 0.5))).toBe(4);
        expect(distanceOf(records, TARGET, castOf(3.7, 0, 0, 1, 0, 0, 0.5))).toBe(0);
        const sideways = castOf(5, 5, 1.25, 0, -1, 0, 0.5), sidewaysEntry = 4 - Math.sqrt(0.25 - 0.0625);
        expect(distanceOf(records, TARGET, sideways)).toBeCloseTo(sidewaysEntry, CLOSE_DIGITS);
        expectContact(contactOf(records, TARGET, sideways, sidewaysEntry), [5, 1, 1], [0, (5 - sidewaysEntry - 1) / 0.5, 0.5]);
    });

    test("a moving sphere meets a turned box on the edge that points at it", () => {
        const records = new ShapeRecords(RECORDS), cast = castOf(0, 0, 0, 1, 0, 0, 0.5);
        turnedBox(records, TARGET, 5, 0, 0, 0, 0, 1, EIGHTH_TURN_RAD, UNIT_SCALE, UNIT_SCALE, UNIT_SCALE, 1, 1, 1);
        const entry = 5 - Math.SQRT2 - 0.5;
        expect(distanceOf(records, TARGET, cast)).toBeCloseTo(entry, FLOAT32_MATRIX_DIGITS);
        expectContact(contactOf(records, TARGET, cast, entry), [5 - Math.SQRT2, 0, 0], [-1, 0, 0], FLOAT32_MATRIX_DIGITS);
        const overCorner = castOf(0, 0, 1.3, 1, 0, 0, 0.5), cornerEntry = 5 - Math.SQRT2 - Math.sqrt(0.25 - 0.09);
        expect(distanceOf(records, TARGET, overCorner)).toBeCloseTo(cornerEntry, FLOAT32_MATRIX_DIGITS);
        expectContact(contactOf(records, TARGET, overCorner, cornerEntry), [5 - Math.SQRT2, 0, 1], [-Math.sqrt(0.25 - 0.09) / 0.5, 0, 0.6], FLOAT32_MATRIX_DIGITS);
    });
});

describe("casts against the shapesOverlap oracle", () => {
    const PAIRS: readonly [string, ShapeWriter, boolean][] = [
        ["ray and sphere", randomSphere, RAYS],
        ["ray and AABB", randomAabb, RAYS],
        ["ray and box", randomBox, RAYS],
        ["sphere and sphere", randomSphere, SPHERE_CASTS],
        ["sphere and AABB", randomAabb, SPHERE_CASTS],
        ["sphere and box", randomBox, SPHERE_CASTS],
    ];
    PAIRS.forEach(([name, writer, rays], k) => {
        test(`${name}: every first touch, point and normal agrees with the smallest overlapping distance`, () => {
            const {failures, hits, grazes} = oracleFindings(writer, rays, ORACLE_SEED + k);
            expect(failures.slice(0, 5)).toEqual([]);
            expect(hits).toBeGreaterThan(ORACLE_TRIALS * MIN_HIT_SHARE);
            expect(grazes).toBeLessThan(ORACLE_TRIALS * MAX_GRAZE_SHARE);
        });
    });
});
