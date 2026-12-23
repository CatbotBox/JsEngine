import {describe, expect, test} from "../testing/harness";
import {Vec} from "../math/types/vec";
import {AABB} from "./aabb";

function valuesOf(box: AABB): number[] {
    return [...AABB.asFloat32Array(box)];
}

describe("AABB", () => {
    test("boxes made from numbers, corners, a copy or a clone hold the same six values, and each accessor reads its own", () => {
        const box = AABB.of(1, 2, 3, 4, 5, 6);
        const same = [AABB.fromMinMax(Vec.alloc3(1, 2, 3), Vec.alloc3(4, 5, 6)), AABB.copy(AABB.alloc(), box), AABB.clone(box), AABB.writeInto(AABB.alloc(), 1, 2, 3, 4, 5, 6)];
        for (const other of same) expect([valuesOf(other), AABB.equals(box, other), other === box]).toEqual([[1, 2, 3, 4, 5, 6], true, false]);
        expect([AABB.xMin(box), AABB.yMin(box), AABB.zMin(box), AABB.xMax(box), AABB.yMax(box), AABB.zMax(box)]).toEqual([1, 2, 3, 4, 5, 6]);
        expect(AABB.equals(box, AABB.of(1, 2, 3, 4, 5, 7))).toBe(false);
    });

    test("wrap keeps the array it was given and refuses a short one; min and max are live corners", () => {
        const raw = new Float32Array([1, 2, 3, 4, 5, 6]), box = AABB.wrap(raw);
        raw[0] = 9;
        expect(AABB.xMin(box)).toBe(9);
        expect(() => AABB.wrap(new Float32Array(5))).toThrow("at least 6");

        Vec.setX(AABB.min(box), 42);
        Vec.setX(AABB.max(box), 43);
        expect(valuesOf(box)).toEqual([42, 2, 3, 43, 5, 6]);
    });

    test("boxes that touch intersect, a gap on any axis separates them, and a box contains itself", () => {
        const box = AABB.of(0, 0, 0, 10, 10, 10);
        for (const other of [AABB.of(5, 5, 5, 15, 15, 15), AABB.of(10, 10, 10, 11, 11, 11), AABB.of(-1, -1, -1, 0, 0, 0)]) expect(AABB.intersects(box, other)).toBe(true);
        for (const other of [AABB.of(11, 0, 0, 12, 1, 1), AABB.of(-2, 0, 0, -1, 1, 1), AABB.of(0, 11, 0, 1, 12, 1), AABB.of(0, -2, 0, 1, -1, 1), AABB.of(0, 0, 11, 1, 1, 12), AABB.of(0, 0, -2, 1, 1, -1)]) {
            expect(AABB.intersects(box, other)).toBe(false);
        }
        for (const other of [AABB.of(1, 1, 1, 2, 2, 2), box]) expect(AABB.contains(box, other)).toBe(true);
        for (const other of [AABB.of(1, 1, 1, 11, 2, 2), AABB.of(1, -1, 1, 2, 2, 2), AABB.of(1, 1, 1, 2, 2, 11)]) expect(AABB.contains(box, other)).toBe(false);
    });

    test("unionInto covers both boxes and may write into an input", () => {
        const a = AABB.of(0, 0, 0, 1, 1, 1), b = AABB.of(5, -5, 2, 6, -4, 3);
        expect(valuesOf(AABB.unionInto(AABB.alloc(), a, b))).toEqual([0, -5, 0, 6, 1, 3]);
        expect(valuesOf(AABB.unionInto(a, a, b))).toEqual([0, -5, 0, 6, 1, 3]);
    });

    test("inflateInto scales about the centre and keeps a point at least one unit wide", () => {
        expect(valuesOf(AABB.inflateInto(AABB.alloc(), AABB.of(0, 0, 0, 10, 20, 30), 2))).toEqual([-5, -10, -15, 15, 30, 45]);
        expect(valuesOf(AABB.inflateInto(AABB.alloc(), AABB.of(1, 1, 1, 1, 1, 1), 2))).toEqual([0.5, 0.5, 0.5, 1.5, 1.5, 1.5]);
    });
});
