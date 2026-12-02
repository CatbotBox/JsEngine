import {describe, expect, test} from "../../testing/harness";
import {NO_ROW_INDEX} from "./uiRowIndex";
import {extendedPrefix, isBlankText, TYPE_AHEAD_RESET_MS, typeAheadLive, typeAheadMatch, typeAheadMatchAmong} from "./uiTypeAhead";

const FRUITS = ["Apple", "avocado", "Banana", "blueberry", "Cherry"];
const APPLE = 0;
const AVOCADO = 1;
const BANANA = 2;
const BLUEBERRY = 3;
const CHERRY = 4;
const TYPED_AT_MS = 1000;
const NUMBERED_ROWS = 1000;
const ROW_DIGITS = 4;

function numberedRow(index: number): string {
    return `Row ${String(index).padStart(ROW_DIGITS, "0")}`;
}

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

    test("labels can come from a lookup by row index instead of an array", () => {
        expect(typeAheadMatchAmong(NUMBERED_ROWS, numberedRow, "row 05", NO_ROW_INDEX)).toBe(500);
        expect(typeAheadMatchAmong(NUMBERED_ROWS, numberedRow, "row 0999", 3)).toBe(999);
        expect(typeAheadMatchAmong(0, numberedRow, "row", NO_ROW_INDEX)).toBe(NO_ROW_INDEX);
    });

    test("typing extends the lower-cased prefix until the reset timeout passes, then starts over", () => {
        expect(extendedPrefix("b", TYPED_AT_MS, TYPED_AT_MS + TYPE_AHEAD_RESET_MS - 1, "L")).toBe("bl");
        expect(extendedPrefix("b", TYPED_AT_MS, TYPED_AT_MS + TYPE_AHEAD_RESET_MS, "L")).toBe("l");
        expect([typeAheadLive("b", TYPED_AT_MS, TYPED_AT_MS + 1), typeAheadLive("", TYPED_AT_MS, TYPED_AT_MS + 1), typeAheadLive("b", TYPED_AT_MS, TYPED_AT_MS + TYPE_AHEAD_RESET_MS)])
            .toEqual([true, false, false]);
    });

    test("only whitespace counts as blank text", () => {
        expect([isBlankText(" "), isBlankText("\t"), isBlankText("a"), isBlankText(" a")]).toEqual([true, true, false, false]);
    });
});
