import {describe, expect, test} from "../../testing/harness";
import {clampedNumber, decimalsOf, formattedNumber, numberFieldText, parsedNumber, roundToDecimals, shortNumberText, snappedNumber, steppedNumber} from "./uiNumberValue";
import type {UiNumberLimits} from "./uiNumberValue";

const JITTER: UiNumberLimits = {min: 0, max: 1, step: 0.05, decimals: 2};
const LIVES: UiNumberLimits = {min: 1, max: 9, step: 1, decimals: 0};
const STEPLESS: UiNumberLimits = {min: 0, max: 10, step: 0, decimals: 1};
const EXACT: UiNumberLimits = {min: -100, max: 100, step: 0.1, decimals: 2, exact: true};
const SINGLE_STEP = 1;
const PAGE_STEPS = 10;

describe("number values", () => {
    test("a step is rounded to the decimals and clamped to the range, and steps multiply the step", () => {
        expect(steppedNumber(0.25, SINGLE_STEP, JITTER)).toBe(0.3);
        expect(steppedNumber(0.3, -SINGLE_STEP, JITTER)).toBe(0.25);
        expect(steppedNumber(0.98, SINGLE_STEP, JITTER)).toBe(1);
        expect(steppedNumber(0.02, -SINGLE_STEP, JITTER)).toBe(0);
        expect(steppedNumber(0.25, PAGE_STEPS, JITTER)).toBe(0.75);
        expect(steppedNumber(3, SINGLE_STEP, LIVES)).toBe(4);
        expect(steppedNumber(9, SINGLE_STEP, LIVES)).toBe(9);
        expect(Number.isInteger(steppedNumber(2.6, SINGLE_STEP, {...LIVES, min: 0}))).toBe(true);
        expect(roundToDecimals(0.1 + 0.2, JITTER.decimals)).toBe(0.3);
        expect([clampedNumber(-3, LIVES), clampedNumber(12, LIVES), clampedNumber(4.4, LIVES)]).toEqual([1, 9, 4]);
    });

    test("a part of a step keeps its decimals in an exact field and is rounded to the shown decimals in others", () => {
        expect([steppedNumber(0.5, 0.1, EXACT), steppedNumber(0.5, 0.3, EXACT), steppedNumber(0.25, 0.1, JITTER), steppedNumber(3, 0.4, LIVES)]).toEqual([0.51, 0.53, 0.26, 3]);
    });

    test("snapping lands on the nearest step counted from the minimum, inside the range, and a stepless range only rounds", () => {
        expect([snappedNumber(4.4, LIVES), snappedNumber(4.6, LIVES), snappedNumber(42, LIVES)]).toEqual([4, 5, 9]);
        expect([snappedNumber(0.26, JITTER), snappedNumber(0.274, JITTER)]).toEqual([0.25, 0.25]);
        expect(snappedNumber(0.276, JITTER)).toBe(0.3);
        expect(snappedNumber(3.14, STEPLESS)).toBe(3.1);
    });

    test("values format to their fixed decimals", () => {
        expect([formattedNumber(0.5, JITTER.decimals), formattedNumber(3, LIVES.decimals), formattedNumber(1.25, 1)]).toEqual(["0.50", "3", "1.3"]);
    });

    test("parsing trims, rounds to the decimals and clamps, and rejects empty or non-finite text", () => {
        expect(parsedNumber(" 0.257 ", JITTER)).toBe(0.26);
        expect(parsedNumber("5", JITTER)).toBe(1);
        expect(parsedNumber("-1e3", JITTER)).toBe(0);
        for (const text of ["", "  ", "abc", "1,5", "Infinity", "NaN"]) expect(parsedNumber(text, JITTER)).toBeUndefined();
    });

    test("the decimals of a number are those of its shortest text, exponents included", () => {
        expect([3, 0.5, 0.125, 1.5e-7, 1e-7, 1e21, -0.25].map(decimalsOf)).toEqual([0, 1, 3, 8, 7, 0, 2]);
    });

    test("an exact field keeps typed decimals and only clamps", () => {
        expect(["0.125", "0.001", "-0.0625", "1e-7", "250"].map(text => parsedNumber(text, EXACT))).toEqual([0.125, 0.001, -0.0625, 1e-7, 100]);
    });

    test("an exact field steps to its step without cutting off the decimals the value had", () => {
        expect([steppedNumber(0.125, SINGLE_STEP, EXACT), steppedNumber(0.2, SINGLE_STEP, EXACT), steppedNumber(0.001, -SINGLE_STEP, EXACT)]).toEqual([0.225, 0.3, -0.099]);
        expect([steppedNumber(0.25, PAGE_STEPS, EXACT), steppedNumber(99.95, SINGLE_STEP, EXACT)]).toEqual([1.25, 100]);
        expect(steppedNumber(1, SINGLE_STEP, {...EXACT, step: 0.0005})).toBe(1.0005);
        expect(Object.is(steppedNumber(0.1, -SINGLE_STEP, EXACT), 0)).toBe(true);
    });

    test("a number's short text keeps seven significant digits, the field's own decimals, and never shows a number as zero", () => {
        const texts: readonly (readonly [number, string])[] = [
            [0, "0.00"],
            [1.9000000000000075, "1.90"],
            [-0.30000000000000004, "-0.30"],
            [12.345678901234567, "12.34568"],
            [1716049.3672716073, "1716049.37"],
            [0.99999999999, "1.00"],
            [0.000123456789012, "0.0001234568"],
            [0.00005, "5e-5"],
            [-7.344975581458642e-8, "-7.34e-8"],
        ];
        expect(texts.map(([value]) => shortNumberText(value, EXACT))).toEqual(texts.map(([, text]) => text));
    });

    test("an exact field's text shows every decimal, at least the field's own", () => {
        expect([0.5, 3, 0.125, 0.001, 1e-7].map(value => numberFieldText(value, EXACT))).toEqual(["0.50", "3.00", "0.125", "0.001", "0.0000001"]);
        expect(Number(numberFieldText(Number.MIN_VALUE, EXACT))).toBe(Number.MIN_VALUE);
        expect(numberFieldText(0.125, JITTER)).toBe("0.13");
    });
});
