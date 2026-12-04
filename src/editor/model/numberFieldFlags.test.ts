import {describe, expect, test} from "../../engine/testing/harness";
import {POSITIVE_INFINITY_WIRE} from "./fieldValueText";
import {boundedNumber, flagStateOf, isNullValue, isUncappedValue, sharedFiniteNumber} from "./numberFieldFlags";

const UNCAPPED = true;
const CAPPED = false;

describe("number field flags", () => {
    test("a flag is on when every value has it and mixed when only some do", () => {
        expect(flagStateOf([null, null], isNullValue)).toEqual({on: true, mixed: false});
        expect(flagStateOf([null, 2], isNullValue)).toEqual({on: false, mixed: true});
        expect(flagStateOf([], isNullValue)).toEqual({on: false, mixed: false});
        expect(flagStateOf([POSITIVE_INFINITY_WIRE], isUncappedValue)).toEqual({on: true, mixed: false});
    });

    test("only a shared finite number is remembered, and numbers are clamped to the range unless uncapped Infinity", () => {
        expect([sharedFiniteNumber([3, 3]), sharedFiniteNumber([3, 4]), sharedFiniteNumber([POSITIVE_INFINITY_WIRE]), sharedFiniteNumber([null])]).toEqual([3, undefined, undefined, undefined]);
        expect(boundedNumber(12, {min: 0, max: 10}, CAPPED)).toBe(10);
        expect(boundedNumber(Number.POSITIVE_INFINITY, {max: 10}, UNCAPPED)).toBe(POSITIVE_INFINITY_WIRE);
    });
});
