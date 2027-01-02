import {describe, expect, test} from "../../testing/harness";
import {depthWithFoot, FOOT_DEPTH_SPAN} from "./spriteFoot";

const VIEW = {width: 96, height: 54};
const DEPTH = 1;
const SMALLEST_STEP_UNITS = 1 / 16;

function depthAt(x: number, y: number, depth = DEPTH): number {
    return Math.fround(depthWithFoot(depth, x, y, VIEW.width, VIEW.height));
}

describe("depthWithFoot", () => {
    test("a foot farther down is nearer, also by the smallest step and beyond the edges of the view", () => {
        for (const y of [-20, 0, 26, 53, 70]) expect(depthAt(48, y + SMALLEST_STEP_UNITS) < depthAt(48, y)).toBe(true);
    });

    test("of two feet at the same height the right one is nearer, so every screen agrees", () => {
        expect(depthAt(40, 20) < depthAt(30, 20)).toBe(true);
        expect(depthAt(90, 20) > depthAt(5, 20 + SMALLEST_STEP_UNITS)).toBe(true);
    });

    test("never leaves the span below its depth, however far away the foot is", () => {
        for (const y of [-10_000, 10_000]) {
            const depth = depthAt(0, y);
            expect(depth <= DEPTH && depth >= DEPTH - 2 * FOOT_DEPTH_SPAN).toBe(true);
        }
        expect(depthAt(48, 54, DEPTH) > depthAt(48, 0, DEPTH - 2 * FOOT_DEPTH_SPAN)).toBe(true);
    });
});
