import {describe, expect, test} from "../../testing/harness";
import {formatCompact, formatHudLines, formatHudText} from "./hudText";

describe("HUD text", () => {
    test("a template's placeholders take their values each time they appear, and one with no value of its own stays as written", () => {
        expect(formatHudText("Score {score}, wave {wave}, {score}", {score: 120, wave: "3"})).toBe("Score 120, wave 3, 120");
        expect(formatHudText("Lives {lives} of {max} {toString}", {lives: 2})).toBe("Lives 2 of {max} {toString}");
        expect(formatHudLines(["FPS: {fps}", "Entities: {entities}"], {fps: 60, entities: 3})).toEqual(["FPS: 60", "Entities: 3"]);
    });

    test("compact numbers shorten thousands and millions to three significant digits, rounding up into the next unit and keeping the sign", () => {
        expect([999, 12_345, 4_560_000, 999_950, -1_500, -42].map(value => formatCompact(value))).toEqual(["999", "12.3k", "4.56M", "1M", "-1.5k", "-42"]);
    });
});
