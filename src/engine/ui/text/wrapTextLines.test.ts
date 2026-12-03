import {describe, expect, test} from "../../testing/harness";
import {FAKE_TEXT_METRICS, NARROW_ADVANCE, WIDE_ADVANCE} from "../../testing/fakeTextMetrics";
import {lineWidthUnits, measureTextExtent} from "./textColumns";
import {COLUMN_METRICS} from "./textMetrics";
import {wrapTextLines} from "./wrapTextLines";

describe("wrapTextLines", () => {
    test("words fill each line up to the width and move whole to the next line", () => {
        expect(wrapTextLines("the quick brown fox", 10, COLUMN_METRICS)).toEqual(["the quick", "brown fox"]);
        expect(wrapTextLines("the quick brown fox", 9, COLUMN_METRICS)).toEqual(["the quick", "brown fox"]);
        expect(wrapTextLines("the quick brown fox", 8, COLUMN_METRICS)).toEqual(["the", "quick", "brown", "fox"]);
    });

    test("text that fits stays one line", () => {
        expect(wrapTextLines("hello world", 11, COLUMN_METRICS)).toEqual(["hello world"]);
        expect(wrapTextLines("hello world", 50, COLUMN_METRICS)).toEqual(["hello world"]);
    });

    test("a word longer than the width is hard-broken and the rest of it starts the next line", () => {
        expect(wrapTextLines("abcdefghij", 4, COLUMN_METRICS)).toEqual(["abcd", "efgh", "ij"]);
        expect(wrapTextLines("ab abcdefgh cd", 4, COLUMN_METRICS)).toEqual(["ab", "abcd", "efgh", "cd"]);
        expect(wrapTextLines("abcdef x", 4, COLUMN_METRICS)).toEqual(["abcd", "ef x"]);
    });

    test("line breaks in the text are kept and each paragraph wraps on its own", () => {
        expect(wrapTextLines("one two\nthree four five", 9, COLUMN_METRICS)).toEqual(["one two", "three", "four five"]);
        expect(wrapTextLines("a\n\nb", 5, COLUMN_METRICS)).toEqual(["a", "", "b"]);
    });

    test("runs of spaces separate words like one space, and empty text is one empty line", () => {
        expect(wrapTextLines("a   b", 5, COLUMN_METRICS)).toEqual(["a b"]);
        expect(wrapTextLines("", 5, COLUMN_METRICS)).toEqual([""]);
        expect(wrapTextLines("   ", 5, COLUMN_METRICS)).toEqual([""]);
    });

    test("fractional widths round down and widths under one column wrap at one column", () => {
        expect(wrapTextLines("ab cd", 4.9, COLUMN_METRICS)).toEqual(["ab", "cd"]);
        expect(wrapTextLines("abc", 0, COLUMN_METRICS)).toEqual(["a", "b", "c"]);
    });

    test("widths count code points, so astral characters take one column each", () => {
        expect(lineWidthUnits("a\u{1F600}b", COLUMN_METRICS)).toBe(3);
        expect(wrapTextLines("\u{1F600}\u{1F600}\u{1F600}", 2, COLUMN_METRICS)).toEqual(["\u{1F600}\u{1F600}", "\u{1F600}"]);
    });

    test("the unwrapped extent is the longest line by the line count", () => {
        expect(measureTextExtent("ab\nabcd\nc", COLUMN_METRICS)).toEqual({widthUnits: 4, lines: 3});
        expect(measureTextExtent("", COLUMN_METRICS)).toEqual({widthUnits: 0, lines: 1});
    });

    test("under proportional metrics words fill a line by their advances plus the space's, and long words break by advance", () => {
        expect(wrapTextLines("iiii WW iiii", 6, FAKE_TEXT_METRICS)).toEqual(["iiii WW", "iiii"]);
        expect(wrapTextLines("iiii WW iiii", 5.9, FAKE_TEXT_METRICS)).toEqual(["iiii", "WW", "iiii"]);
        expect(wrapTextLines("WWWiii", 2.5, FAKE_TEXT_METRICS)).toEqual(["W", "W", "Wii", "i"]);
        expect(measureTextExtent("iW\nWW", FAKE_TEXT_METRICS)).toEqual({widthUnits: "WW".length * WIDE_ADVANCE, lines: 2});
        expect(lineWidthUnits("iW", FAKE_TEXT_METRICS)).toBe(NARROW_ADVANCE + WIDE_ADVANCE);
    });
});
