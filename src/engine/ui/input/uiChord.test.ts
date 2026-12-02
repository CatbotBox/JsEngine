import {describe, expect, test} from "../../testing/harness";
import {NO_MODIFIERS} from "../../input/inputEvent";
import type {KeyDownEvent, Modifiers} from "../../input/inputEvent";
import {Key} from "../../input/key";
import {chordMatches, UiChordParser} from "./uiChord";

function keyDown(key: Key, modifiers: Modifiers = NO_MODIFIERS): KeyDownEvent {
    return {type: "keyDown", key, repeat: false, ...modifiers};
}

describe("UiChordParser", () => {
    test("modifiers and one key join with +, in any case, by Key name or Key value", () => {
        const parser = new UiChordParser();
        expect(parser.parse("ctrl+s")).toEqual({key: Key.S, ctrl: true, alt: false, shift: false, meta: false});
        expect(parser.parse("Ctrl + Shift + Enter")).toEqual({key: Key.Enter, ctrl: true, alt: false, shift: true, meta: false});
        expect(parser.parse("alt+meta+return").key).toBe(Key.Enter);
        expect(parser.parse("F5")).toEqual({key: Key.F5, ...NO_MODIFIERS});
        expect([parser.parse("ctrl+-").key, parser.parse("Num1").key, parser.parse("pageup").key]).toEqual([Key.Minus, Key.Num1, Key.PageUp]);
    });

    test("a chord is parsed once and reused", () => {
        const parser = new UiChordParser();
        expect(parser.parse("ctrl+z")).toBe(parser.parse("ctrl+z"));
    });

    test("a chord with no key, an unknown key or two keys throws naming the chord", () => {
        const parser = new UiChordParser();
        expect(() => parser.parse("ctrl+shift")).toThrow('UiShortcut chord "ctrl+shift" names no key');
        expect(() => parser.parse("ctrl+banana")).toThrow('"banana"');
        expect(() => parser.parse("a+b")).toThrow('"b"');
        expect(() => parser.parse("")).toThrow("names no key");
    });

    test("a chord matches a key-down with exactly its modifiers", () => {
        const save = new UiChordParser().parse("ctrl+s");
        expect(chordMatches(save, keyDown(Key.S, {...NO_MODIFIERS, ctrl: true}))).toBe(true);
        expect(chordMatches(save, keyDown(Key.S, {...NO_MODIFIERS, ctrl: true, shift: true}))).toBe(false);
        expect(chordMatches(save, keyDown(Key.S))).toBe(false);
        expect(chordMatches(save, keyDown(Key.A, {...NO_MODIFIERS, ctrl: true}))).toBe(false);
    });
});
