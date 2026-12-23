import {describe, expect, test} from "../../testing/harness";
import {NO_ROW_INDEX} from "./uiRowIndex";
import {extendedPrefix, isBlankText, TYPE_AHEAD_RESET_MS, typeAheadMatch} from "./uiTypeAhead";

const FRUITS = ["Apple", "avocado", "Banana", "blueberry", "Cherry"];
const APPLE = 0;
const AVOCADO = 1;
const BANANA = 2;
const BLUEBERRY = 3;
const CHERRY = 4;

describe("type-ahead", () => {
    test("a first letter jumps to the next option starting with it, case-insensitively, wrapping past the end", () => {
        expect(typeAheadMatch(FRUITS, "b", APPLE)).toBe(BANANA);
        expect(typeAheadMatch(FRUITS, "a", APPLE)).toBe(AVOCADO);
        expect(typeAheadMatch(FRUITS, "a", AVOCADO)).toBe(APPLE);
        expect(typeAheadMatch(FRUITS, "c", NO_ROW_INDEX)).toBe(CHERRY);
    });

    test("repeating one letter cycles through the options it starts", () => {
        expect(typeAheadMatch(FRUITS, "bb", BANANA)).toBe(BLUEBERRY);
        expect(typeAheadMatch(FRUITS, "bbb", BLUEBERRY)).toBe(BANANA);
    });

    test("a longer prefix keeps the current option while it still matches and otherwise finds the next one that does", () => {
        expect(typeAheadMatch(FRUITS, "bl", BANANA)).toBe(BLUEBERRY);
        expect(typeAheadMatch(FRUITS, "blu", BLUEBERRY)).toBe(BLUEBERRY);
        expect(typeAheadMatch(FRUITS, "av", APPLE)).toBe(AVOCADO);
        expect(typeAheadMatch(FRUITS, "zz", APPLE)).toBe(NO_ROW_INDEX);
        expect(typeAheadMatch([], "a", NO_ROW_INDEX)).toBe(NO_ROW_INDEX);
    });

    test("typing extends the lower-cased prefix until the reset timeout passes, and only whitespace is blank", () => {
        expect([extendedPrefix("b", 0, TYPE_AHEAD_RESET_MS - 1, "L"), extendedPrefix("b", 0, TYPE_AHEAD_RESET_MS, "L")]).toEqual(["bl", "l"]);
        expect([" ", "\t", " a"].map(isBlankText)).toEqual([true, true, false]);
    });
});
