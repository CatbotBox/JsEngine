import {describe, expect, test} from "@jsengine/engine/testing";
import {litPipsOf, pipPlacements} from "./countdownLooks";

const ALL_PIPS = 12;

describe("switch countdown", () => {
    test("shows every pip on a switch at rest and just after a press", () => {
        expect(litPipsOf({pressed: false, remainingMs: 0, openMs: 6000})).toBe(ALL_PIPS);
        expect(litPipsOf({pressed: true, remainingMs: 6000, openMs: 6000})).toBe(ALL_PIPS);
    });

    test("keeps the last pip until the time is up", () => {
        expect(litPipsOf({pressed: true, remainingMs: 3000, openMs: 6000})).toBe(ALL_PIPS / 2);
        expect(litPipsOf({pressed: true, remainingMs: 1, openMs: 6000})).toBe(1);
        expect(litPipsOf({pressed: true, remainingMs: 0, openMs: 6000})).toBe(0);
    });

    test("a shorter ring drops pips without moving the others", () => {
        expect(pipPlacements(5)).toEqual(pipPlacements(ALL_PIPS).slice(0, 5));
        expect(new Set(pipPlacements(ALL_PIPS).map(({at}) => at.map(units => units.toFixed(3)).join(" "))).size).toBe(ALL_PIPS);
    });
});
