import {describe, expect, test} from "../testing/harness";
import {distanceBetween} from "./distanceBetween";
import {Vec2, Vec3} from "./types/vec";

describe("distanceBetween", () => {
    test("is the straight line between two points of two or three axes, in either order", () => {
        const near = Vec3.alloc(1, -2, 3), far = Vec3.alloc(3, 4, 6);
        expect([distanceBetween(near, far), distanceBetween(far, near), distanceBetween(near, near)]).toEqual([7, 7, 0]);
        expect(distanceBetween(Vec2.alloc(-1, 0), Vec2.alloc(2, 4))).toBe(5);
    });
});
