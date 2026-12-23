import {describe, expect, test} from "../../src/engine/testing/harness";
import {plainWords, rangeOf, valueText} from "../../docs/scripts/live/exampleControl";
import type {ControlledNumber} from "../../docs/scripts/live/exampleControl";

const IN_WHOLE_NUMBERS = {isWhole: true, options: undefined};

function numberField(key: string): ControlledNumber {
    return {key, isWhole: false, options: undefined};
}

describe("the range of a live value", () => {
    test("a name is written in plain words", () => {
        expect(plainWords("unitsPerSecond")).toBe("units per second");
        expect(plainWords("size")).toBe("size");
    });

    test("a measure goes from nothing to three times its value", () => {
        expect(rangeOf(numberField("unitsPerSecond"), 30)).toEqual({least: 0, most: 90, step: 1});
        expect(rangeOf(numberField("distanceUnits"), 4)).toEqual({least: 0, most: 12, step: 0.2});
        expect(rangeOf(numberField("bounciness"), 0.3)).toEqual({least: 0, most: 1, step: 0.01});
        expect(rangeOf(numberField("gravityFactor"), 1)).toEqual({least: 0, most: 3, step: 0.05});
    });

    test("a negative number can go to nothing and to the other side of its limit", () => {
        const {least, most, step} = rangeOf(numberField("1"), -9.81);
        expect([least <= -29, most >= 29, step]).toEqual([true, true, 0.5]);
    });

    test("a count is whole and starts at one", () => {
        expect(rangeOf(numberField("cratesPerFloor"), 5)).toEqual({least: 1, most: 15, step: 1});
        expect(rangeOf({key: "floors", ...IN_WHOLE_NUMBERS}, 0)).toEqual({least: 0, most: 1, step: 1});
    });

    test("the schema's own limits win", () => {
        expect(rangeOf({key: "mass", isWhole: false, options: {min: 2, max: 8, step: 2}}, 4)).toEqual({least: 2, most: 8, step: 2});
    });

    test("values are written as in the code", () => {
        expect([valueText(true), valueText(0.1 + 0.2), valueText("Dynamic")]).toEqual(["true", "0.3", "Dynamic"]);
    });
});
