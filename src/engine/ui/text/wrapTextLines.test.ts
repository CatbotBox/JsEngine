import {describe, expect, test} from "../../testing/harness";
import {FAKE_TEXT_METRICS, WIDE_ADVANCE} from "../../testing/fakeTextMetrics";
import {measureTextExtent} from "./textColumns";
import {COLUMN_METRICS} from "./textMetrics";
import {wrapTextLines} from "./wrapTextLines";

describe("wrapTextLines", () => {
    test("in columns, words fill each line up to the width and longer ones break across lines", () => {
        const wrapped: readonly (readonly [string, string, number, readonly string[]])[] = [
            ["words fill a line and move whole to the next", "the quick brown fox", 10, ["the quick", "brown fox"]],
            ["a line may fill the width exactly", "the quick brown fox", 9, ["the quick", "brown fox"]],
            ["narrower", "the quick brown fox", 8, ["the", "quick", "brown", "fox"]],
            ["text that fits stays one line", "hello world", 11, ["hello world"]],
            ["a long word is broken and its rest starts the next line", "ab abcdefgh cd", 4, ["ab", "abcd", "efgh", "cd"]],
            ["the rest of a broken word takes the next word", "abcdef x", 4, ["abcd", "ef x"]],
            ["each paragraph wraps on its own", "one two\nthree four five", 9, ["one two", "three", "four five"]],
            ["an empty line stays", "a\n\nb", 5, ["a", "", "b"]],
            ["runs of spaces separate like one", "a   b", 5, ["a b"]],
            ["empty text is one empty line", "", 5, [""]],
            ["blank text is one empty line", "   ", 5, [""]],
            ["a fractional width rounds down", "ab cd", 4.9, ["ab", "cd"]],
            ["a width under one column wraps at one", "abc", 0, ["a", "b", "c"]],
            ["an astral character takes one column", "\u{1F600}\u{1F600}\u{1F600}", 2, ["\u{1F600}\u{1F600}", "\u{1F600}"]],
        ];
        for (const [name, text, width, lines] of wrapped) expect([name, wrapTextLines(text, width, COLUMN_METRICS)]).toEqual([name, lines]);
    });

    test("under proportional metrics words fill a line by their advances plus the space's, and long words break by advance", () => {
        expect(wrapTextLines("iiii WW iiii", 6, FAKE_TEXT_METRICS)).toEqual(["iiii WW", "iiii"]);
        expect(wrapTextLines("iiii WW iiii", 5.9, FAKE_TEXT_METRICS)).toEqual(["iiii", "WW", "iiii"]);
        expect(wrapTextLines("WWWiii", 2.5, FAKE_TEXT_METRICS)).toEqual(["W", "W", "Wii", "i"]);
    });

    test("the unwrapped extent is the longest line by the line count", () => {
        expect(measureTextExtent("ab\nabcd\nc", COLUMN_METRICS)).toEqual({widthUnits: 4, lines: 3});
        expect(measureTextExtent("", COLUMN_METRICS)).toEqual({widthUnits: 0, lines: 1});
        expect(measureTextExtent("iW\nWW", FAKE_TEXT_METRICS)).toEqual({widthUnits: "WW".length * WIDE_ADVANCE, lines: 2});
    });
});
