import {describe, expect, test} from "@jsengine/engine/testing";
import {headingFrameOf, shortestTurnRad, turnedToward} from "./turning";

const HEADINGS = 16;
const QUARTER_TURN_RAD = Math.PI / 2;

describe("turning pictures", () => {
    test("a heading picks the nearest drawn direction and wraps around", () => {
        expect(headingFrameOf(0, HEADINGS)).toBe(0);
        expect(headingFrameOf(QUARTER_TURN_RAD, HEADINGS)).toBe(4);
        expect(headingFrameOf(-QUARTER_TURN_RAD, HEADINGS)).toBe(12);
        expect(headingFrameOf(Math.PI * 2 - 0.01, HEADINGS)).toBe(0);
        expect(headingFrameOf(3, 1)).toBe(0);
    });

    test("turning takes the short way around", () => {
        expect(shortestTurnRad(3, -3)).toBeCloseTo(Math.PI * 2 - 6);
        expect(shortestTurnRad(-3, 3)).toBeCloseTo(6 - Math.PI * 2);
    });

    test("a limited turn stops at its limit and lands exactly on the target", () => {
        expect(turnedToward(0, 1, 0.25)).toBe(0.25);
        expect(turnedToward(0, -1, 0.25)).toBe(-0.25);
        expect(turnedToward(0.9, 1, 0.25)).toBe(1);
    });
});
