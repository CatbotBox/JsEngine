import {describe, expect, test} from "../../testing/harness";
import {ContactCandidates} from "./contactCandidates";
import {ContactManifolds, MAX_MANIFOLD_POINTS, NO_MANIFOLD} from "./contactManifolds";

const CAPACITY = 64;
const OCTAGON_CORNERS = 8;
const OCTAGON_RADIUS = 1;
const SHALLOW = 0.01, DEEP = 0.05;
const UP_X = 0, UP_Y = 1, UP_Z = 0;
const DEEPEST_CORNER = 5;
const TINY_UNITS = 1e-9;

function octagon(depthOf: (corner: number) => number): ContactCandidates {
    const candidates = new ContactCandidates(CAPACITY);
    for (let k = 0; k < OCTAGON_CORNERS; k++) {
        const angle = k * 2 * Math.PI / OCTAGON_CORNERS;
        candidates.add(Math.cos(angle) * OCTAGON_RADIUS, 0, Math.sin(angle) * OCTAGON_RADIUS, depthOf(k), k);
    }
    return candidates;
}

function writtenFeatures(out: ContactManifolds, manifold: number): number[] {
    const first = out.firstPoint[manifold];
    return Array.from(out.feature.subarray(first, first + out.pointCount[manifold]));
}

function coveredArea(out: ContactManifolds, manifold: number): number {
    const first = out.firstPoint[manifold], count = out.pointCount[manifold];
    const points = Array.from({length: count}, (_, k) => [out.pointX[first + k], out.pointZ[first + k]]);
    points.sort((p, q) => Math.atan2(p[1], p[0]) - Math.atan2(q[1], q[0]));
    let twiceArea = 0;
    for (let k = 0; k < count; k++) {
        const [x0, z0] = points[k], [x1, z1] = points[(k + 1) % count];
        twiceArea += x0 * z1 - x1 * z0;
    }
    return Math.abs(twiceArea) / 2;
}

describe("ContactCandidates", () => {
    test("up to four points are written as they are, in order", () => {
        const candidates = new ContactCandidates(CAPACITY), out = new ContactManifolds();
        candidates.add(0, 0, 0, SHALLOW, 3);
        candidates.add(1, 0, 0, DEEP, 1);
        candidates.add(1, 0, 1, SHALLOW, 2);
        const manifold = candidates.writeInto(out, UP_X, UP_Y, UP_Z);
        expect(writtenFeatures(out, manifold)).toEqual([3, 1, 2]);
        expect(out.depth[out.firstPoint[manifold] + 1]).toBe(DEEP);
    });

    test("no candidates write no manifold", () => {
        const out = new ContactManifolds();
        expect(new ContactCandidates(CAPACITY).writeInto(out, UP_X, UP_Y, UP_Z)).toBe(NO_MANIFOLD);
        expect(out.count).toBe(0);
    });

    test("an octagon reduces to four points keeping the deepest and the largest square", () => {
        const out = new ContactManifolds();
        const candidates = octagon(corner => corner === DEEPEST_CORNER ? DEEP : SHALLOW);
        const manifold = candidates.writeInto(out, UP_X, UP_Y, UP_Z);
        const features = writtenFeatures(out, manifold);
        expect(features.length).toBe(MAX_MANIFOLD_POINTS);
        expect(features.includes(DEEPEST_CORNER)).toBe(true);
        expect(coveredArea(out, manifold)).toBeCloseTo(2 * OCTAGON_RADIUS * OCTAGON_RADIUS, 9);
    });

    test("coincident points merge into the deeper one", () => {
        const candidates = new ContactCandidates(CAPACITY), out = new ContactManifolds();
        candidates.add(0, 0, 0, SHALLOW, 1);
        candidates.add(TINY_UNITS, 0, 0, DEEP, 2);
        candidates.add(1, 0, 0, SHALLOW, 3);
        candidates.add(1, 0, TINY_UNITS, SHALLOW, 4);
        candidates.mergeCoincident();
        expect(candidates.count).toBe(2);
        const manifold = candidates.writeInto(out, UP_X, UP_Y, UP_Z);
        expect(writtenFeatures(out, manifold)).toEqual([2, 3]);
        expect(out.depth[out.firstPoint[manifold]]).toBe(DEEP);
    });

    test("collinear points beyond four keep the deepest and the farthest from it", () => {
        const candidates = new ContactCandidates(CAPACITY), out = new ContactManifolds();
        const xs = [0, 1, 2, 3, 4, 5];
        xs.forEach((x, k) => candidates.add(x, 0, 0, x === 2 ? DEEP : SHALLOW, k));
        const manifold = candidates.writeInto(out, UP_X, UP_Y, UP_Z);
        expect(writtenFeatures(out, manifold)).toEqual([2, 5]);
    });

    test("a repeated feature is written once", () => {
        const candidates = new ContactCandidates(CAPACITY), out = new ContactManifolds();
        candidates.add(0, 0, 0, DEEP, 7);
        candidates.add(1, 0, 0, SHALLOW, 7);
        const manifold = candidates.writeInto(out, UP_X, UP_Y, UP_Z);
        expect(writtenFeatures(out, manifold)).toEqual([7]);
    });
});
