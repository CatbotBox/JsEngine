import {Key, keyForCharacter} from "../../engine/input";

const TAB_KEY_CODE = 9;
const ENTER_KEY_CODE = 13;
const ESCAPE_KEY_CODE = 27;
const BACKSPACE_KEY_CODE = 127;
const MENU_KEY_CODE = 57363;
const LEFT_ALT_KEY_CODE = 57443;
const RIGHT_ALT_KEY_CODE = 57449;
const KEYPAD_0_KEY_CODE = 57399;
const KEYPAD_DIGIT_COUNT = 10;
const KEYPAD_DECIMAL_KEY_CODE = 57409;
const KEYPAD_DIVIDE_KEY_CODE = 57410;
const KEYPAD_MULTIPLY_KEY_CODE = 57411;
const KEYPAD_SUBTRACT_KEY_CODE = 57412;
const KEYPAD_ADD_KEY_CODE = 57413;
const KEYPAD_ENTER_KEY_CODE = 57414;
const KEYPAD_EQUAL_KEY_CODE = 57415;
const KEYPAD_SEPARATOR_KEY_CODE = 57416;
const KEYPAD_LEFT_KEY_CODE = 57417;
const KEYPAD_RIGHT_KEY_CODE = 57418;
const KEYPAD_UP_KEY_CODE = 57419;
const KEYPAD_DOWN_KEY_CODE = 57420;
const KEYPAD_PAGE_UP_KEY_CODE = 57421;
const KEYPAD_PAGE_DOWN_KEY_CODE = 57422;
const KEYPAD_HOME_KEY_CODE = 57423;
const KEYPAD_END_KEY_CODE = 57424;
const KEYPAD_INSERT_KEY_CODE = 57425;
const KEYPAD_DELETE_KEY_CODE = 57426;

const INSERT_TILDE_NUMBER = 2;
const DELETE_TILDE_NUMBER = 3;
const PAGE_UP_TILDE_NUMBER = 5;
const PAGE_DOWN_TILDE_NUMBER = 6;
const HOME_TILDE_NUMBER = 7;
const END_TILDE_NUMBER = 8;
const F1_TILDE_NUMBER = 11;
const F2_TILDE_NUMBER = 12;
const F3_TILDE_NUMBER = 13;
const F4_TILDE_NUMBER = 14;
const F5_TILDE_NUMBER = 15;
const F6_TILDE_NUMBER = 17;
const F7_TILDE_NUMBER = 18;
const F8_TILDE_NUMBER = 19;
const F9_TILDE_NUMBER = 20;
const F10_TILDE_NUMBER = 21;
const F11_TILDE_NUMBER = 23;
const F12_TILDE_NUMBER = 24;

export const KEY_BY_TILDE_NUMBER: ReadonlyMap<number, Key> = new Map([
    [INSERT_TILDE_NUMBER, Key.Insert], [DELETE_TILDE_NUMBER, Key.Delete],
    [PAGE_UP_TILDE_NUMBER, Key.PageUp], [PAGE_DOWN_TILDE_NUMBER, Key.PageDown],
    [HOME_TILDE_NUMBER, Key.Home], [END_TILDE_NUMBER, Key.End],
    [F1_TILDE_NUMBER, Key.F1], [F2_TILDE_NUMBER, Key.F2], [F3_TILDE_NUMBER, Key.F3], [F4_TILDE_NUMBER, Key.F4],
    [F5_TILDE_NUMBER, Key.F5], [F6_TILDE_NUMBER, Key.F6], [F7_TILDE_NUMBER, Key.F7], [F8_TILDE_NUMBER, Key.F8],
    [F9_TILDE_NUMBER, Key.F9], [F10_TILDE_NUMBER, Key.F10], [F11_TILDE_NUMBER, Key.F11], [F12_TILDE_NUMBER, Key.F12],
]);

export const KEY_BY_LETTER_FINAL: ReadonlyMap<string, Key> = new Map([
    ["A", Key.Up], ["B", Key.Down], ["C", Key.Right], ["D", Key.Left],
    ["F", Key.End], ["H", Key.Home], ["P", Key.F1], ["Q", Key.F2], ["S", Key.F4],
]);

const KEYPAD_CHARACTER_BY_KEY_CODE: readonly (readonly [number, string])[] = [
    [KEYPAD_DECIMAL_KEY_CODE, "."], [KEYPAD_DIVIDE_KEY_CODE, "/"], [KEYPAD_MULTIPLY_KEY_CODE, "*"],
    [KEYPAD_SUBTRACT_KEY_CODE, "-"], [KEYPAD_ADD_KEY_CODE, "+"], [KEYPAD_EQUAL_KEY_CODE, "="],
    [KEYPAD_SEPARATOR_KEY_CODE, ","],
];

function functionalKeyTable(): ReadonlyMap<number, Key> {
    const table = new Map<number, Key>([
        [TAB_KEY_CODE, Key.Tab], [ENTER_KEY_CODE, Key.Enter], [ESCAPE_KEY_CODE, Key.Escape],
        [BACKSPACE_KEY_CODE, Key.Backspace], [MENU_KEY_CODE, Key.ContextMenu], [KEYPAD_ENTER_KEY_CODE, Key.Enter],
        [LEFT_ALT_KEY_CODE, Key.Alt], [RIGHT_ALT_KEY_CODE, Key.Alt],
        [KEYPAD_LEFT_KEY_CODE, Key.Left], [KEYPAD_RIGHT_KEY_CODE, Key.Right],
        [KEYPAD_UP_KEY_CODE, Key.Up], [KEYPAD_DOWN_KEY_CODE, Key.Down],
        [KEYPAD_PAGE_UP_KEY_CODE, Key.PageUp], [KEYPAD_PAGE_DOWN_KEY_CODE, Key.PageDown],
        [KEYPAD_HOME_KEY_CODE, Key.Home], [KEYPAD_END_KEY_CODE, Key.End],
        [KEYPAD_INSERT_KEY_CODE, Key.Insert], [KEYPAD_DELETE_KEY_CODE, Key.Delete],
    ]);
    const keypadCharacters = [...KEYPAD_CHARACTER_BY_KEY_CODE];
    for (let digit = 0; digit < KEYPAD_DIGIT_COUNT; digit++) keypadCharacters.push([KEYPAD_0_KEY_CODE + digit, String(digit)]);
    for (const [keyCode, character] of keypadCharacters) {
        const mapped = keyForCharacter(character);
        if (mapped !== undefined) table.set(keyCode, mapped.key);
    }
    return table;
}

export const KEY_BY_FUNCTIONAL_KEY_CODE = functionalKeyTable();
