import {describe, expect, test} from "../../testing/harness";
import {sphereOverlapsSphere} from "./sphere";

const RADIUS_A = 1, RADIUS_B = 2;
const TOUCHING = RADIUS_A + RADIUS_B;
const GAP = 0.01;

describe("sphereOverlapsSphere", () => {
    test("spheres whose surfaces touch overlap", () => {
        expect(sphereOverlapsSphere(0, 0, 0, RADIUS_A, TOUCHING, 0, 0, RADIUS_B)).toBe(true);
        expect(sphereOverlapsSphere(0, 0, 0, RADIUS_A, 0, 0, -TOUCHING, RADIUS_B)).toBe(true);
    });

    test("spheres just apart do not", () => {
        expect(sphereOverlapsSphere(0, 0, 0, RADIUS_A, TOUCHING + GAP, 0, 0, RADIUS_B)).toBe(false);
        expect(sphereOverlapsSphere(0, 0, 0, RADIUS_A, 0, TOUCHING + GAP, 0, RADIUS_B)).toBe(false);
    });

    test("a sphere inside another overlaps it", () => {
        expect(sphereOverlapsSphere(0, 0, 0, RADIUS_B, GAP, 0, 0, RADIUS_A)).toBe(true);
    });
});
