import {describe, expect, test} from "../testing/harness";
import {holdsUnshowableCharacters, oneLineText, shortText} from "./oneLineText";

const LONG = 5_000_000;

describe("a text from a project on one line", () => {
    test("loses line breaks, control characters and characters that turn the text around", () => {
        for (const mark of ["\n", "\r\n", "\u2028", "\u2029", "\u0000", "\u0085", "\u202E", "\u2066", "\u200F", "\uFEFF"]) {
            expect([mark, holdsUnshowableCharacters(mark), oneLineText(`a${mark.repeat(40)}b`, 80)]).toEqual([mark, true, "a b"]);
        }
        expect(oneLineText("\n\n Nice game \n", 80)).toBe("Nice game");
    });

    test("keeps every script, its joiners and emoji", () => {
        for (const text of ["Café Ünïcode", "ゲーム", "می\u200Cخواهم", "👩\u200D🚀 Space", "A  B"]) expect([holdsUnshowableCharacters(text), oneLineText(text, 80)]).toEqual([false, text]);
    });

    test("is cut with an ellipsis, never inside a character", () => {
        expect([oneLineText("abcdef", 6), oneLineText("abcdefg", 6), oneLineText("😀😀😀😀", 3), oneLineText("😀😀😀", 3)]).toEqual(["abcdef", "abcde…", "😀😀…", "😀😀😀"]);
        expect([...oneLineText("W ".repeat(LONG), 80)].length).toBe(80);
    });

    test("a message keeps a few lines", () => {
        expect([shortText("a\nb\nc", 80, 3), shortText("a\nb\nc\nd", 80, 3), shortText("abcdef", 4, 3)]).toEqual(["a\nb\nc", "a\nb\nc\n…", "abc…"]);
    });
});
