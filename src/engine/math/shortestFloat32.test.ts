import {describe, expect, test} from "../testing/harness";
import {shortestFloat32} from "./shortestFloat32";

describe("shortestFloat32", () => {
    test("a float32 becomes the shortest decimal that rounds back to it", () => {
        expect(shortestFloat32(Math.fround(3.3))).toBe(3.3);
        expect(shortestFloat32(Math.fround(-1.1))).toBe(-1.1);
        expect(shortestFloat32(Math.fround(0.01))).toBe(0.01);
        expect(shortestFloat32(Math.fround(1 / 3))).toBe(0.33333334);
        expect(Math.fround(shortestFloat32(Math.fround(1 / 3)))).toBe(Math.fround(1 / 3));
    });

    test("numbers that are not float32, and non-finite ones, stay as they are", () => {
        expect(shortestFloat32(0.1 + 0.2)).toBe(0.1 + 0.2);
        expect(shortestFloat32(Number.POSITIVE_INFINITY)).toBe(Number.POSITIVE_INFINITY);
        expect(Number.isNaN(shortestFloat32(Number.NaN))).toBe(true);
        expect(shortestFloat32(2)).toBe(2);
    });
});
