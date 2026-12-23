import {describe, expect, test} from "../../testing/harness";
import {Vec3, Vec4} from "../../math/types/vec";
import {dropZ} from "../shapes/dropZ";
import {ShapeRecords} from "../shapeRecords";
import {collidePartsInto} from "./collideParts";
import {ContactManifolds, NO_MANIFOLD} from "./contactManifolds";

const SPHERE = 0, FLOOR = 1, CUBE = 2, TURNED = 3, FAR_SPHERE = 4;
const SHAPES = 5;
const KEEP_Z = false, IGNORE_Z = true;
const CLOSE_DIGITS = 9;
const SAME_UNITS = 1e-12;

function scene(): ShapeRecords {
    const records = new ShapeRecords(SHAPES);
    records.setSphere(SPHERE, 0.3, 0.6, 0.1, 0.7);
    records.setAabb(FLOOR, -10, -1, -10, 10, 0, 10);
    records.setAabb(CUBE, -0.5, -0.05, -0.5, 0.5, 0.95, 0.5);
    records.setRotatedBox(TURNED, Vec3.alloc(0.4, 0.5, 0), Vec3.alloc(0.5, 0.5, 0.5), Vec4.alloc(0, 0, Math.sin(Math.PI / 12), Math.cos(Math.PI / 12)));
    records.setSphere(FAR_SPHERE, 50, 50, 50, 1);
    return records;
}

function normalOf(out: ContactManifolds, manifold: number): number[] {
    return [out.normalX[manifold], out.normalY[manifold], out.normalZ[manifold]];
}

function pointsOf(out: ContactManifolds, manifold: number): number[][] {
    const first = out.firstPoint[manifold];
    return Array.from({length: out.pointCount[manifold]}, (_, k) => [out.pointX[first + k], out.pointY[first + k], out.pointZ[first + k], out.depth[first + k]]);
}

function unmatchedPoints(actual: number[][], expected: number[][], toleranceUnits: number): number {
    const left = [...expected];
    for (const point of actual) {
        const match = left.findIndex(candidate => candidate.every((value, c) => Math.abs(value - point[c]) <= toleranceUnits));
        if (match < 0) return actual.length;
        left.splice(match, 1);
    }
    return left.length;
}

describe("collidePartsInto", () => {
    const records = scene();
    const pairs = [[SPHERE, FLOOR], [SPHERE, CUBE], [SPHERE, TURNED], [FLOOR, CUBE], [FLOOR, TURNED], [CUBE, TURNED]];

    test("swapping any pair negates the normal and keeps the points and depths", () => {
        for (const [a, b] of pairs) {
            const out = new ContactManifolds();
            const forward = collidePartsInto(out, records, a, records, b, KEEP_Z), backward = collidePartsInto(out, records, b, records, a, KEEP_Z);
            normalOf(out, backward).forEach((value, k) => expect(value).toBeCloseTo(-normalOf(out, forward)[k], CLOSE_DIGITS));
            expect(out.pointCount[backward]).toBe(out.pointCount[forward]);
            expect(unmatchedPoints(pointsOf(out, backward), pointsOf(out, forward), SAME_UNITS)).toBe(0);
        }
    });

    test("separated parts write nothing", () => {
        const out = new ContactManifolds();
        for (const other of [SPHERE, FLOOR, CUBE, TURNED]) {
            expect(collidePartsInto(out, records, FAR_SPHERE, records, other, KEEP_Z)).toBe(NO_MANIFOLD);
            expect(collidePartsInto(out, records, other, records, FAR_SPHERE, KEEP_Z)).toBe(NO_MANIFOLD);
        }
        expect([out.count, out.pointTotal]).toEqual([0, 0]);
    });

    test("ignoring z keeps every normal and point in the plane", () => {
        const flat = scene();
        for (let k = 0; k < SHAPES; k++) dropZ(flat, k);
        const out = new ContactManifolds();
        for (const [a, b] of pairs) {
            collidePartsInto(out, flat, a, flat, b, IGNORE_Z);
            collidePartsInto(out, flat, b, flat, a, IGNORE_Z);
        }
        expect(out.count).toBe(pairs.length * 2);
        for (let m = 0; m < out.count; m++) expect(Object.is(out.normalZ[m], 0)).toBe(true);
        for (let p = 0; p < out.pointTotal; p++) expect(Object.is(out.pointZ[p], 0)).toBe(true);
    });

});
