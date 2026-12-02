import {describe, expect, test} from "../../testing/harness";
import {formatCompact, formatHudLines, formatHudText} from "./hudText";

const SHOWN_LINES = ["FPS: 60", "Entities: 3"];

describe("formatHudText", () => {
    test("fills each named placeholder with its value", () => {
        expect(formatHudText("Score {score}, wave {wave}", {score: 120, wave: "3"})).toBe("Score 120, wave 3");
    });

    test("fills a placeholder every time it appears", () => {
        expect(formatHudText("{n} + {n}", {n: 2})).toBe("2 + 2");
    });

    test("leaves a placeholder with no value as written", () => {
        expect(formatHudText("Lives {lives} of {max}", {lives: 2})).toBe("Lives 2 of {max}");
    });

    test("ignores values inherited from the object prototype", () => {
        expect(formatHudText("{toString}", {})).toBe("{toString}");
    });

    test("formats every line of a template", () => {
        expect(formatHudLines(["FPS: {fps}", "Entities: {entities}"], {fps: 60, entities: 3})).toEqual(SHOWN_LINES);
    });
});

describe("formatCompact", () => {
    test("writes a number below a thousand as it is", () => {
        expect(formatCompact(999)).toBe("999");
    });

    test("shortens thousands and millions to three significant digits", () => {
        expect(formatCompact(12_345)).toBe("12.3k");
        expect(formatCompact(4_560_000)).toBe("4.56M");
    });

    test("moves to the next unit when rounding reaches a thousand", () => {
        expect(formatCompact(999_950)).toBe("1M");
    });

    test("keeps the sign of a negative number", () => {
        expect(formatCompact(-1_500)).toBe("-1.5k");
        expect(formatCompact(-42)).toBe("-42");
    });
});
