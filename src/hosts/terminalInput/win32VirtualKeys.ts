import {Key, keyForCharacter} from "../../engine/input";

const VK_BACK = 0x08;
const VK_TAB = 0x09;
const VK_RETURN = 0x0d;
const VK_ESCAPE = 0x1b;
const VK_MENU = 0x12;
const VK_SPACE = 0x20;
const VK_PRIOR = 0x21;
const VK_NEXT = 0x22;
const VK_END = 0x23;
const VK_HOME = 0x24;
const VK_LEFT = 0x25;
const VK_UP = 0x26;
const VK_RIGHT = 0x27;
const VK_DOWN = 0x28;
const VK_INSERT = 0x2d;
const VK_DELETE = 0x2e;
const VK_0 = 0x30;
const VK_9 = 0x39;
const VK_A = 0x41;
const VK_Z = 0x5a;
const VK_APPS = 0x5d;
const VK_NUMPAD0 = 0x60;
const NUMPAD_DIGIT_COUNT = 10;
const VK_MULTIPLY = 0x6a;
const VK_ADD = 0x6b;
const VK_SUBTRACT = 0x6d;
const VK_DECIMAL = 0x6e;
const VK_DIVIDE = 0x6f;
const VK_F1 = 0x70;
const VK_OEM_1 = 0xba;
const VK_OEM_PLUS = 0xbb;
const VK_OEM_COMMA = 0xbc;
const VK_OEM_MINUS = 0xbd;
const VK_OEM_PERIOD = 0xbe;
const VK_OEM_2 = 0xbf;
const VK_OEM_3 = 0xc0;
const VK_OEM_4 = 0xdb;
const VK_OEM_5 = 0xdc;
const VK_OEM_6 = 0xdd;
const VK_OEM_7 = 0xde;

const FUNCTION_KEYS_FROM_F1: readonly Key[] = [
    Key.F1, Key.F2, Key.F3, Key.F4, Key.F5, Key.F6, Key.F7, Key.F8, Key.F9, Key.F10, Key.F11, Key.F12,
];

const NUMPAD_CHARACTER_BY_VIRTUAL_KEY: readonly (readonly [number, string])[] = [
    [VK_MULTIPLY, "*"], [VK_ADD, "+"], [VK_SUBTRACT, "-"], [VK_DECIMAL, "."], [VK_DIVIDE, "/"],
];

function virtualKeyTable(): ReadonlyMap<number, Key> {
    const table = new Map<number, Key>([
        [VK_BACK, Key.Backspace], [VK_TAB, Key.Tab], [VK_RETURN, Key.Enter], [VK_ESCAPE, Key.Escape],
        [VK_SPACE, Key.Space], [VK_PRIOR, Key.PageUp], [VK_NEXT, Key.PageDown], [VK_END, Key.End],
        [VK_HOME, Key.Home], [VK_LEFT, Key.Left], [VK_UP, Key.Up], [VK_RIGHT, Key.Right], [VK_DOWN, Key.Down],
        [VK_INSERT, Key.Insert], [VK_DELETE, Key.Delete], [VK_APPS, Key.ContextMenu], [VK_MENU, Key.Alt],
        [VK_OEM_1, Key.Semicolon], [VK_OEM_PLUS, Key.Equal], [VK_OEM_COMMA, Key.Comma], [VK_OEM_MINUS, Key.Minus],
        [VK_OEM_PERIOD, Key.Period], [VK_OEM_2, Key.Slash], [VK_OEM_3, Key.Backquote],
        [VK_OEM_4, Key.BracketLeft], [VK_OEM_5, Key.Backslash], [VK_OEM_6, Key.BracketRight], [VK_OEM_7, Key.Quote],
    ]);
    FUNCTION_KEYS_FROM_F1.forEach((key, offset) => table.set(VK_F1 + offset, key));

    const characters = [...NUMPAD_CHARACTER_BY_VIRTUAL_KEY];
    for (let digit = 0; digit < NUMPAD_DIGIT_COUNT; digit++) characters.push([VK_NUMPAD0 + digit, String(digit)]);
    for (let virtualKey = VK_0; virtualKey <= VK_9; virtualKey++) characters.push([virtualKey, String.fromCharCode(virtualKey)]);
    for (let virtualKey = VK_A; virtualKey <= VK_Z; virtualKey++) {
        characters.push([virtualKey, String.fromCharCode(virtualKey).toLowerCase()]);
    }
    for (const [virtualKey, character] of characters) {
        const mapped = keyForCharacter(character);
        if (mapped !== undefined) table.set(virtualKey, mapped.key);
    }
    return table;
}

export const KEY_BY_VIRTUAL_KEY = virtualKeyTable();
