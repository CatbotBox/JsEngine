import {describe, expect, test} from "../../testing/harness";
import {formatHudLines, formatHudText} from "./hudText";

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
