import {describe, expect, test} from "../../testing/harness";
import {expectClose} from "../../testing/physicsShapeChecks";
import {Vec3, Vec4} from "../../math/types/vec";
import {CAPSULE_SHAPE_EXTENSION} from "../capsuleShapeExtension";
import {installShapeExtension} from "../shapeExtensions";
import {dropCapsuleZ, setCapsule, SHAPE_CAPSULE} from "../shapes/capsule";
import {dropZ} from "../shapes/dropZ";
import {ShapeRecords} from "../shapeRecords";
import {collidePartsInto} from "./collideParts";
import {ContactManifolds, NO_MANIFOLD} from "./contactManifolds";

installShapeExtension(SHAPE_CAPSULE, CAPSULE_SHAPE_EXTENSION);

const CAPSULE = 0, OTHER = 1, SHAPES = 2;
const KEEP_Z = false, IGNORE_Z = true;
const CLOSE_DIGITS = 9;
const SAME_UNITS = 1e-12;
const RADIUS_UNITS = 0.5, HALF_UNITS = 1;
const SINK_UNITS = 0.01;
const NUDGE_UNITS = 0.002, NUDGE_RADIANS = 0.002;
const TILT_RADIANS = 0.3;
const QUARTER_TURN_Q = Math.SQRT1_2;

interface Contact {
    readonly normal: number[];
    readonly points: number[][];
    readonly features: number[];
}

type Place = (records: ShapeRecords) => void;

function pair(capsule: Place, other: Place): ShapeRecords {
    const records = new ShapeRecords(SHAPES);
    capsule(records);
    other(records);
    return records;
}

function lyingCapsule(x: number, y: number, z: number, ax: number = 1, ay: number = 0, az: number = 0, half: number = HALF_UNITS, radius: number = RADIUS_UNITS): Place {
    const length = Math.hypot(ax, ay, az);
    return records => setCapsule(records, CAPSULE, x, y, z, ax / length, ay / length, az / length, half, radius);
}

function otherCapsule(x: number, y: number, z: number, ax: number, ay: number, az: number, half: number, radius: number): Place {
    const length = Math.hypot(ax, ay, az);
    return records => setCapsule(records, OTHER, x, y, z, ax / length, ay / length, az / length, half, radius);
}

function floor(top: number = 0, halfX: number = 5): Place {
    return records => records.setAabb(OTHER, -halfX, top - 1, -5, halfX, top, 5);
}

function turnedFloor(top: number, halfX: number, radians: number): Place {
    return records => records.setRotatedBox(OTHER, Vec3.alloc(0, top - 1, 0), Vec3.alloc(halfX, 1, 5), Vec4.alloc(0, Math.sin(radians / 2), 0, Math.cos(radians / 2)));
}

function collide(records: ShapeRecords, a: number, b: number, ignoreZ: boolean = KEEP_Z, out: ContactManifolds = new ContactManifolds()): Contact | undefined {
    const manifold = collidePartsInto(out, records, a, records, b, ignoreZ);
    if (manifold === NO_MANIFOLD) return undefined;
    const first = out.firstPoint[manifold], count = out.pointCount[manifold];
    return {
        normal: [out.normalX[manifold], out.normalY[manifold], out.normalZ[manifold]],
        points: Array.from({length: count}, (_, k) => [out.pointX[first + k], out.pointY[first + k], out.pointZ[first + k], out.depth[first + k]]),
        features: Array.from({length: count}, (_, k) => out.feature[first + k]),
    };
}

function sortedPoints(contact: Contact): number[][] {
    return [...contact.points].sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
}

function expectPoints(contact: Contact, expected: number[][]): void {
    const actual = sortedPoints(contact), wanted = [...expected].sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
    expect(actual.length).toBe(wanted.length);
    actual.forEach((point, k) => expectClose(point, wanted[k]));
}

function expectSwapSymmetric(records: ShapeRecords, ignoreZ: boolean = KEEP_Z): void {
    const forward = collide(records, CAPSULE, OTHER, ignoreZ)!, backward = collide(records, OTHER, CAPSULE, ignoreZ)!;
    forward.normal.forEach((value, k) => expect(backward.normal[k]).toBeCloseTo(-value, CLOSE_DIGITS));
    const a = sortedPoints(forward), b = sortedPoints(backward);
    expect(b.length).toBe(a.length);
    a.forEach((point, k) => point.forEach((value, c) => expect(Math.abs(b[k][c] - value)).toBeLessThan(SAME_UNITS)));
}

describe("capsule contacts", () => {
    test("a sphere resting on the capsule's side gets one point midway between the surfaces, normal from the capsule to the sphere", () => {
        const records = pair(lyingCapsule(0, 0, 0), records => records.setSphere(OTHER, 0.4, 1.2, 0, 0.75));
        const contact = collide(records, CAPSULE, OTHER)!;
        expectClose(contact.normal, [0, 1, 0]);
        expectPoints(contact, [[0.4, 0.475, 0, 0.05]]);
        expectSwapSymmetric(records);
        const cap = collide(pair(lyingCapsule(0, 0, 0), records => records.setSphere(OTHER, 2.2, 0, 0, 0.75)), OTHER, CAPSULE)!;
        expectClose(cap.normal, [-1, 0, 0]);
        expectPoints(cap, [[1.475, 0, 0, 0.05]]);
    });

    test("a capsule lying flat on a box face gets two points under its segment ends, each as deep as its end", () => {
        const records = pair(lyingCapsule(0, RADIUS_UNITS - SINK_UNITS, 0), floor());
        const contact = collide(records, OTHER, CAPSULE)!;
        expectClose(contact.normal, [0, 1, 0]);
        expectPoints(contact, [[-1, -SINK_UNITS / 2, 0, SINK_UNITS], [1, -SINK_UNITS / 2, 0, SINK_UNITS]]);
        expect(new Set(contact.features).size).toBe(2);
        expectSwapSymmetric(records);
    });

    test("a capsule hanging over a face edge is clipped at the face's side, keeping the end on the face", () => {
        const records = pair(lyingCapsule(1.5, RADIUS_UNITS - SINK_UNITS, 0), floor(0, 1));
        const contact = collide(records, OTHER, CAPSULE)!;
        expectClose(contact.normal, [0, 1, 0]);
        expectPoints(contact, [[0.5, -SINK_UNITS / 2, 0, SINK_UNITS], [1, -SINK_UNITS / 2, 0, SINK_UNITS]]);
        expectSwapSymmetric(records);
    });

    test("a tilted capsule touching a face with one end gets one point at that end", () => {
        const c = Math.cos(TILT_RADIANS), s = Math.sin(TILT_RADIANS);
        const records = pair(lyingCapsule(0, s + RADIUS_UNITS - SINK_UNITS, 0, c, s, 0), floor());
        const contact = collide(records, OTHER, CAPSULE)!;
        expectClose(contact.normal, [0, 1, 0]);
        expectPoints(contact, [[-c, -SINK_UNITS / 2, 0, SINK_UNITS]]);
        expectSwapSymmetric(records);
    });

    test("a capsule beside a box edge gets one point between the edge and its surface, in the middle of a parallel run", () => {
        const offset = 0.3, gap = offset * Math.SQRT2, depth = RADIUS_UNITS - gap, toMidpoint = -depth / 2 / Math.SQRT2;
        const parallel = pair(lyingCapsule(1 + offset, offset, 0.4, 0, 0, 1, 2), records => records.setAabb(OTHER, -1, -1, -1, 1, 0, 1));
        const contact = collide(parallel, OTHER, CAPSULE)!;
        expectClose(contact.normal, [Math.SQRT1_2, Math.SQRT1_2, 0]);
        expectPoints(contact, [[1 + toMidpoint, toMidpoint, 0, depth]]);
        expectSwapSymmetric(parallel);
        const crossing = pair(lyingCapsule(1 + offset, offset, 0.4, 1, -1, 0, 2), records => records.setAabb(OTHER, -1, -1, -1, 1, 0, 1));
        const across = collide(crossing, OTHER, CAPSULE)!;
        expectClose(across.normal, [Math.SQRT1_2, Math.SQRT1_2, 0]);
        expectPoints(across, [[1 + toMidpoint, toMidpoint, 0.4, depth]]);
    });

    test("a capsule whose segment sinks into a box is pushed out of the nearest face with both ends", () => {
        const records = pair(lyingCapsule(0, -0.1, 0), floor());
        const contact = collide(records, OTHER, CAPSULE)!;
        expectClose(contact.normal, [0, 1, 0]);
        expectPoints(contact, [[-1, -0.1 - RADIUS_UNITS + 0.3, 0, 0.6], [1, -0.1 - RADIUS_UNITS + 0.3, 0, 0.6]]);
        expectSwapSymmetric(records);
    });

    test("a capsule whose segment cuts through a box edge is pushed out across the edge, in space and in the plane", () => {
        const sink = 0.1;
        for (const ignoreZ of [KEEP_Z, IGNORE_Z]) {
            const records = pair(lyingCapsule(1 - sink, -sink, 0, 1, -1, 0, 2), records => records.setAabb(OTHER, -1, -1, -1, 1, 0, 1));
            if (ignoreZ) dropCapsuleZ(records, CAPSULE);
            const contact = collide(records, OTHER, CAPSULE, ignoreZ)!;
            expectClose(contact.normal, [Math.SQRT1_2, Math.SQRT1_2, 0]);
            expect(contact.points.length).toBe(1);
            expect(contact.points[0][3]).toBeCloseTo(RADIUS_UNITS + sink * Math.SQRT2, CLOSE_DIGITS);
            expectSwapSymmetric(records, ignoreZ);
        }
    });

    test("capsules crossing at right angles get one point between their surfaces", () => {
        const records = pair(lyingCapsule(0, 0, 0), otherCapsule(0.2, 0.7, 0, 0, 0, 1, 2, 0.25));
        const contact = collide(records, CAPSULE, OTHER)!;
        expectClose(contact.normal, [0, 1, 0]);
        expectPoints(contact, [[0.2, 0.475, 0, 0.05]]);
        expectSwapSymmetric(records);
    });

    test("parallel capsules overlapping along their length get two points at the ends of the overlap", () => {
        const records = pair(lyingCapsule(0, 0, 0), otherCapsule(1.2, 0.7, 0, 1, 0, 0, 1, 0.25));
        const contact = collide(records, CAPSULE, OTHER)!;
        expectClose(contact.normal, [0, 1, 0]);
        expectPoints(contact, [[0.2, 0.475, 0, 0.05], [1, 0.475, 0, 0.05]]);
        expect(new Set(contact.features).size).toBe(2);
        expectSwapSymmetric(records);
        const endToEnd = collide(pair(lyingCapsule(0, 0, 0), otherCapsule(2.6, 0.1, 0, 1, 0, 0, 1, 0.25)), CAPSULE, OTHER)!;
        expect(endToEnd.points.length).toBe(1);
    });

    test("separated shapes give no contact", () => {
        const out = new ContactManifolds();
        expect(collide(pair(lyingCapsule(0, 3, 0), floor()), CAPSULE, OTHER, KEEP_Z, out)).toBeUndefined();
        expect(collide(pair(lyingCapsule(0, 0, 0), records => records.setSphere(OTHER, 1.4, 0.4, 0, 0.05)), CAPSULE, OTHER, KEEP_Z, out)).toBeUndefined();
        expect(collide(pair(lyingCapsule(0, 0, 0), otherCapsule(0, 0.8, 0, 0, 0, 1, 1, 0.25)), OTHER, CAPSULE, KEEP_Z, out)).toBeUndefined();
        expect([out.count, out.pointTotal]).toEqual([0, 0]);
    });

    test("a small move keeps every point's feature, so warm starting finds the same points", () => {
        const placements: Place[][] = [
            [lyingCapsule(0, RADIUS_UNITS - SINK_UNITS, 0), floor()],
            [lyingCapsule(1.5, RADIUS_UNITS - SINK_UNITS, 0), floor(0, 1)],
            [lyingCapsule(0, 0, 0), otherCapsule(1.2, 0.7, 0, 1, 0, 0, 1, 0.25)],
            [lyingCapsule(0, 0, 0), otherCapsule(0.2, 0.7, 0, 0, 0, 1, 2, 0.25)],
        ];
        const nudged: Place[][] = [
            [lyingCapsule(NUDGE_UNITS, RADIUS_UNITS - SINK_UNITS - NUDGE_UNITS, NUDGE_UNITS, 1, NUDGE_RADIANS, NUDGE_RADIANS), floor()],
            [lyingCapsule(1.5 - NUDGE_UNITS, RADIUS_UNITS - SINK_UNITS, NUDGE_UNITS, 1, -NUDGE_RADIANS, 0), floor(0, 1)],
            [lyingCapsule(NUDGE_UNITS, 0, NUDGE_UNITS, 1, NUDGE_RADIANS * 0.1, 0), otherCapsule(1.2, 0.7, 0, 1, 0, 0, 1, 0.25)],
            [lyingCapsule(NUDGE_UNITS, NUDGE_UNITS, 0, 1, 0, NUDGE_RADIANS), otherCapsule(0.2, 0.7, 0, 0, 0, 1, 2, 0.25)],
        ];
        placements.forEach(([capsule, other], k) => {
            const before = collide(pair(capsule, other), OTHER, CAPSULE)!, after = collide(pair(nudged[k][0], nudged[k][1]), OTHER, CAPSULE)!;
            expect([...after.features].sort()).toEqual([...before.features].sort());
        });
    });

    test("ignoring z keeps every normal and point in the plane, and a stadium on a stadium stands on two points", () => {
        const flat: [Place, Place][] = [
            [lyingCapsule(0.2, RADIUS_UNITS - SINK_UNITS, 3, 1, 0, 0.4), floor()],
            [lyingCapsule(0, 0, 2), otherCapsule(1.2, 0.7, -1, 1, 0, 0, 1, 0.25)],
            [lyingCapsule(0, 0, 2), records => records.setSphere(OTHER, 0.4, 1.2, -3, 0.75)],
            [lyingCapsule(0.3, RADIUS_UNITS - SINK_UNITS, 0), turnedFloor(0, 5, QUARTER_TURN_Q)],
            [lyingCapsule(0, 0.2, 0), otherCapsule(0, 0, 0, 0, 1, 0, 1, 0.5)],
        ];
        for (const [capsule, other] of flat) {
            const records = pair(capsule, other);
            dropCapsuleZ(records, CAPSULE);
            if (records.kind[OTHER] === SHAPE_CAPSULE) dropCapsuleZ(records, OTHER);
            else dropZ(records, OTHER);
            for (const [a, b] of [[CAPSULE, OTHER], [OTHER, CAPSULE]]) {
                const contact = collide(records, a, b, IGNORE_Z)!;
                expect(Object.is(contact.normal[2], 0)).toBe(true);
                for (const point of contact.points) expect(Object.is(point[2], 0)).toBe(true);
            }
        }
        const stadiums = pair(lyingCapsule(0, 0, 0), otherCapsule(0.5, 0.7, 0, 1, 0, 0, 1, 0.25));
        expect(collide(stadiums, CAPSULE, OTHER, IGNORE_Z)!.points.length).toBe(2);
    });
});
