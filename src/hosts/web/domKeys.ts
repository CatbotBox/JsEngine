import {Key, keyForCharacter} from "../../engine/input/key";
import type {DomKeyboardEvent, DomModifierState} from "./domInputEvents";

const NAMED_KEYS: ReadonlyMap<string, Key> = new Map([
    ["ArrowUp", Key.Up], ["ArrowDown", Key.Down], ["ArrowLeft", Key.Left], ["ArrowRight", Key.Right],
    ["Enter", Key.Enter], ["Tab", Key.Tab], ["Escape", Key.Escape], ["Backspace", Key.Backspace],
    ["Delete", Key.Delete], ["Insert", Key.Insert], ["Home", Key.Home], ["End", Key.End],
    ["PageUp", Key.PageUp], ["PageDown", Key.PageDown], ["ContextMenu", Key.ContextMenu],
    ["F1", Key.F1], ["F2", Key.F2], ["F3", Key.F3], ["F4", Key.F4], ["F5", Key.F5], ["F6", Key.F6],
    ["F7", Key.F7], ["F8", Key.F8], ["F9", Key.F9], ["F10", Key.F10], ["F11", Key.F11], ["F12", Key.F12],
    ["Shift", Key.Shift], ["Control", Key.Ctrl], ["Alt", Key.Alt], ["Meta", Key.Meta],
]);
const BROWSER_KEYS: ReadonlySet<Key> = new Set([
    Key.F1, Key.F2, Key.F3, Key.F4, Key.F5, Key.F6, Key.F7, Key.F8, Key.F9, Key.F10, Key.F11, Key.F12,
]);
const LETTER_OR_DIGIT_CODE = /^(?:Key([A-Z])|Digit([0-9]))$/;
const LETTER_OR_DIGIT = /^[a-z0-9]$/i;

const FIRST_PRINTABLE_CODE_POINT = 0x20;
const DELETE_CODE_POINT = 0x7f;

const IME_PROCESS_KEY = "Process";
const IME_PROCESS_KEY_CODE = 229;

export function isImeKey(event: DomKeyboardEvent): boolean {
    return event.isComposing === true || event.key === IME_PROCESS_KEY || event.keyCode === IME_PROCESS_KEY_CODE;
}

function keyOfCode(code: string): Key | undefined {
    const match = LETTER_OR_DIGIT_CODE.exec(code);
    if (match === null) return undefined;
    return keyForCharacter((match[1] ?? match[2]).toLowerCase())?.key;
}

function keyOfAltSymbol({key, code, altKey}: Pick<DomKeyboardEvent, "key" | "code" | "altKey">): Key | undefined {
    return altKey && !LETTER_OR_DIGIT.test(key) ? keyOfCode(code) : undefined;
}

export function keyOf(event: Pick<DomKeyboardEvent, "key" | "code" | "altKey">): Key | undefined {
    return NAMED_KEYS.get(event.key) ?? keyOfAltSymbol(event) ?? keyForCharacter(event.key)?.key ?? keyOfCode(event.code);
}

export function typedText(event: DomKeyboardEvent): string | undefined {
    const altGraph = event.ctrlKey && event.altKey;
    const unmodified = !event.ctrlKey && !event.altKey;
    if (event.metaKey || !(unmodified || altGraph)) return undefined;
    const codePoint = event.key.codePointAt(0);
    if (codePoint === undefined || String.fromCodePoint(codePoint).length !== event.key.length) return undefined;
    if (codePoint < FIRST_PRINTABLE_CODE_POINT || codePoint === DELETE_CODE_POINT) return undefined;
    return event.key;
}

export function consumesKey(key: Key, event: DomModifierState): boolean {
    return !event.ctrlKey && !event.metaKey && !BROWSER_KEYS.has(key);
}
