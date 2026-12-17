import {describe, expect, test} from "../../../engine/testing/harness";
import {MIN_WIRE_SAMPLES, wirePoints} from "./blueprintWires";

const SAMPLES = 9;
const DIGITS = 6;

describe("blueprint wires", () => {
    test("a wire runs from its output to its input in the asked number of samples", () => {
        const {xs, ys} = wirePoints({x: 0, y: 0}, {x: 200, y: 100}, SAMPLES);
        expect([xs.length, xs[0], ys[0], xs[SAMPLES - 1], ys[SAMPLES - 1]]).toEqual([SAMPLES, 0, 0, 200, 100]);
        expect(ys[(SAMPLES - 1) / 2]).toBeCloseTo(50, DIGITS);
        expect(wirePoints({x: 0, y: 0}, {x: 1, y: 1}, 0).xs.length).toBe(MIN_WIRE_SAMPLES);
    });

    test("it leaves and enters its pins horizontally, bending outwards even when the input is left of the output", () => {
        const {xs, ys} = wirePoints({x: 100, y: 0}, {x: 0, y: 50}, SAMPLES);
        expect(xs[1]).toBeGreaterThan(100);
        expect(xs[SAMPLES - 2]).toBeLessThan(0);
        expect(Math.abs(ys[1] - ys[0])).toBeLessThan(Math.abs(xs[1] - xs[0]));
    });
});
