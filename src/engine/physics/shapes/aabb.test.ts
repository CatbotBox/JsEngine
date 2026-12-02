import {describe, expect, test} from "../../testing/harness";
import {AABB_STRIDE} from "../../datatypes/aabb";
import {aabbContainsPoint, aabbOverlapsAabb, growAabbToInclude, sphereOverlapsAabb, writeAabb, writeEmptyAabb} from "./aabb";

const GAP = 0.01;
const FIRST = 0, SECOND = AABB_STRIDE;
const PAIR = 2;

function unitBoxes(secondMinX: number): Float64Array {
    const bounds = new Float64Array(PAIR * AABB_STRIDE);
    writeAabb(bounds, FIRST, 0, 0, 0, 1, 1, 1);
    writeAabb(bounds, SECOND, secondMinX, 0, 0, secondMinX + 1, 1, 1);
    return bounds;
}

describe("aabbOverlapsAabb", () => {
    test("boxes sharing a face overlap", () => {
        const bounds = unitBoxes(1);
        expect(aabbOverlapsAabb(bounds, FIRST, bounds, SECOND)).toBe(true);
        expect(aabbOverlapsAabb(bounds, SECOND, bounds, FIRST)).toBe(true);
    });

    test("boxes just apart do not", () => {
        const bounds = unitBoxes(1 + GAP);
        expect(aabbOverlapsAabb(bounds, FIRST, bounds, SECOND)).toBe(false);
    });
});

describe("sphereOverlapsAabb", () => {
    const box = new Float64Array(AABB_STRIDE);
    writeAabb(box, FIRST, 0, 0, 0, 1, 1, 1);

    test("touches a face at exactly its radius", () => {
        expect(sphereOverlapsAabb(2, 0.5, 0.5, 1, box, FIRST)).toBe(true);
        expect(sphereOverlapsAabb(2 + GAP, 0.5, 0.5, 1, box, FIRST)).toBe(false);
    });

    test("measures to the closest corner, not the face planes", () => {
        expect(sphereOverlapsAabb(2, 2, 0.5, 1, box, FIRST)).toBe(false);
        expect(sphereOverlapsAabb(1.6, 1.6, 0.5, 1, box, FIRST)).toBe(true);
    });

    test("a centre inside the box always overlaps", () => {
        expect(sphereOverlapsAabb(0.5, 0.5, 0.5, 0, box, FIRST)).toBe(true);
    });
});

describe("aabbContainsPoint", () => {
    test("includes the boundary and excludes points just outside", () => {
        const box = new Float64Array(AABB_STRIDE);
        writeAabb(box, FIRST, -1, -1, -1, 1, 1, 1);
        expect(aabbContainsPoint(box, FIRST, 1, -1, 0)).toBe(true);
        expect(aabbContainsPoint(box, FIRST, 0, 0, 1 + GAP)).toBe(false);
    });
});

describe("growAabbToInclude", () => {
    test("an empty box grows to exactly what it includes", () => {
        const bounds = unitBoxes(3);
        const union = new Float64Array(AABB_STRIDE);
        writeEmptyAabb(union, FIRST);
        expect(aabbContainsPoint(union, FIRST, 0, 0, 0)).toBe(false);
        growAabbToInclude(union, FIRST, bounds, FIRST);
        growAabbToInclude(union, FIRST, bounds, SECOND);
        expect(Array.from(union)).toEqual([0, 0, 0, 4, 1, 1]);
    });
});
