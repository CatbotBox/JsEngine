import {describe, expect, test} from "../../src/engine/testing/harness";
import {numberStepsOf, valueText} from "../../docs/scripts/live/liveNumber";
import type {ChangeableNumber} from "../../docs/scripts/live/liveNumber";

function numberField(key: string): ChangeableNumber {
    return {key, isWhole: false, options: undefined};
}

describe("the steps of a live number", () => {
    test("a measure has round steps that fit its size", () => {
        for (const [key, start, step] of [["unitsPerSecond", 30, 1], ["distanceUnits", 4, 0.2], ["bounciness", 0.3, 0.01], ["gravityFactor", 1, 0.05], ["mass", 1, 0.05], ["1", -9.81, 0.5]] as const) {
            expect(numberStepsOf(numberField(key), start)).toEqual({isWhole: false, step});
        }
    });

    test("a count goes by whole numbers", () => {
        expect(numberStepsOf(numberField("cratesPerFloor"), 5)).toEqual({isWhole: false, step: 1});
        expect(numberStepsOf({key: "floors", isWhole: true, options: undefined}, 0)).toEqual({isWhole: true, step: 1});
    });

    test("the schema's own step wins", () => {
        expect(numberStepsOf({key: "bounciness", isWhole: false, options: {min: 2, max: 8, step: 2}}, 0.5)).toEqual({isWhole: false, step: 2});
    });
});

describe("the text of a live value", () => {
    test("values are written as in the code", () => {
        expect([true, 0.1 + 0.2, "Dynamic", -9.81, 100_000, 0].map(valueText)).toEqual(["true", "0.3", "Dynamic", "-9.81", "100000", "0"]);
    });

    test("very long and very small numbers are written short", () => {
        expect([1e9, 123_456_789_012, 1_234_567_890_123, -1e300, 1e-9, 1234567.123456].map(valueText)).toEqual(["1000000000", "123456789012", "1.23457e+12", "-1e+300", "1e-9", "1.23457e+6"]);
    });
});
