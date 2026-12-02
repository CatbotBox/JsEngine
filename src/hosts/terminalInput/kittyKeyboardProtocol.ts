import {keyForCharacter} from "../../engine/input";
import type {CharacterKey, Modifiers} from "../../engine/input";
import {isPrintableCodePoint} from "./keyReport";
import type {KeyReport, KeyTransition} from "./keyReport";
import {KEY_BY_FUNCTIONAL_KEY_CODE, KEY_BY_LETTER_FINAL, KEY_BY_TILDE_NUMBER} from "./kittyKeyTables";

const CSI = "\x1b[";

const DISAMBIGUATE_ESCAPE_CODES_FLAG = 0b1;
const REPORT_EVENT_TYPES_FLAG = 0b10;
const REPORT_ALL_KEYS_AS_ESCAPE_CODES_FLAG = 0b1000;
const REPORT_ASSOCIATED_TEXT_FLAG = 0b10000;
// 27 = 1 + 2 + 8 + 16. 8 sends plain keys (letters, Enter) as escape codes too, so they report releases; 16 keeps their typed text.
const PUSHED_FLAGS = DISAMBIGUATE_ESCAPE_CODES_FLAG | REPORT_EVENT_TYPES_FLAG
    | REPORT_ALL_KEYS_AS_ESCAPE_CODES_FLAG | REPORT_ASSOCIATED_TEXT_FLAG;

export const PUSH_KITTY_KEYBOARD_FLAGS = `${CSI}>${PUSHED_FLAGS}u`;
export const QUERY_KITTY_KEYBOARD_FLAGS = `${CSI}?u`;
export const POP_KITTY_KEYBOARD_FLAGS = `${CSI}<u`;

export const KITTY_FLAGS_REPLY = /\x1b\[\?(\d+)u/y;
export const KITTY_KEY_REPORT = /\x1b\[(\d[\d:;]*)u/y;
export const KITTY_FUNCTIONAL_KEY_REPORT = /\x1b\[(\d*)(?:;(\d*)(?::(\d+))?)?([ABCDEFHPQS~])/y;

export interface KittyKeyReport extends KeyReport {
    readonly eventTypeReported: boolean;
}

const DECIMAL = 10;
const FIELD_SEPARATOR = ";";
const SUBFIELD_SEPARATOR = ":";
const NO_FIELD = "";

const SHIFT_BIT = 0b1;
const ALT_BIT = 0b10;
const CTRL_BIT = 0b100;
const SUPER_BIT = 0b1000;
const META_BIT = 0b100000;
const MODIFIER_ENCODING_OFFSET = 1;
const NO_MODIFIER_BITS = 0;

const REPEAT_EVENT_TYPE = 2;
const RELEASE_EVENT_TYPE = 3;

const FIRST_PRIVATE_USE_CODE_POINT = 0xe000;
const LAST_PRIVATE_USE_CODE_POINT = 0xf8ff;
const LAST_CODE_POINT = 0x10ffff;

const TILDE_FINAL = "~";

const UNSHIFTED = false;

function isPrivateUseCodePoint(codePoint: number): boolean {
    return codePoint >= FIRST_PRIVATE_USE_CODE_POINT && codePoint <= LAST_PRIVATE_USE_CODE_POINT;
}

function isCodePoint(value: number): boolean {
    return Number.isInteger(value) && value >= 0 && value <= LAST_CODE_POINT;
}

function characterKeyOf(keyCode: number): CharacterKey | undefined {
    const functional = KEY_BY_FUNCTIONAL_KEY_CODE.get(keyCode);
    if (functional !== undefined) return {key: functional, shift: UNSHIFTED};
    if (!isCodePoint(keyCode)) return undefined;
    return keyForCharacter(String.fromCodePoint(keyCode));
}

function modifierBitsOf(field: string): number {
    const encoded = Number.parseInt(field, DECIMAL);
    if (Number.isNaN(encoded) || encoded < MODIFIER_ENCODING_OFFSET) return NO_MODIFIER_BITS;
    return encoded - MODIFIER_ENCODING_OFFSET;
}

function modifiersOf(bits: number): Modifiers {
    return {
        ctrl: (bits & CTRL_BIT) !== 0,
        alt: (bits & ALT_BIT) !== 0,
        shift: (bits & SHIFT_BIT) !== 0,
        meta: (bits & (SUPER_BIT | META_BIT)) !== 0,
    };
}

function transitionOf(eventType: string | undefined): KeyTransition {
    const type = Number.parseInt(eventType ?? NO_FIELD, DECIMAL);
    if (type === REPEAT_EVENT_TYPE) return "repeat";
    if (type === RELEASE_EVENT_TYPE) return "release";
    return "press";
}

function isReported(eventType: string | undefined): boolean {
    return eventType !== undefined && eventType !== NO_FIELD;
}

function associatedText(field: string): string | undefined {
    const codePoints = field.split(SUBFIELD_SEPARATOR)
        .map(codePoint => Number.parseInt(codePoint, DECIMAL))
        .filter(codePoint => isCodePoint(codePoint) && isPrintableCodePoint(codePoint));
    return codePoints.length === 0 ? undefined : String.fromCodePoint(...codePoints);
}

// Fallback for terminals that ignore flag 16 and send no text field: an unmodified printable key types itself.
function unmodifiedKeyText(keyCode: number, modifiers: Modifiers): string | undefined {
    if (modifiers.shift || modifiers.ctrl || modifiers.alt || modifiers.meta) return undefined;
    if (!isCodePoint(keyCode) || !isPrintableCodePoint(keyCode) || isPrivateUseCodePoint(keyCode)) return undefined;
    return String.fromCodePoint(keyCode);
}

function reportedText(transition: KeyTransition, textField: string, keyCode: number, modifiers: Modifiers): string | undefined {
    if (transition === "release") return undefined;
    if (textField !== NO_FIELD) return associatedText(textField);
    return unmodifiedKeyText(keyCode, modifiers);
}

export function kittyFlagsReplyReportsEventTypes(reply: RegExpExecArray): boolean {
    return (Number.parseInt(reply[1], DECIMAL) & REPORT_EVENT_TYPES_FLAG) !== 0;
}

export function kittyFunctionalReportHasEventType(report: RegExpExecArray): boolean {
    return isReported(report[3]);
}

export function readKittyKeyReport(report: RegExpExecArray): KittyKeyReport {
    const [keyField, modifierField = NO_FIELD, textField = NO_FIELD] = report[1].split(FIELD_SEPARATOR);
    const keyCode = Number.parseInt(keyField.split(SUBFIELD_SEPARATOR)[0], DECIMAL);
    const [modifierBits, eventType] = modifierField.split(SUBFIELD_SEPARATOR);
    const modifiers = modifiersOf(modifierBitsOf(modifierBits));
    const mapped = characterKeyOf(keyCode);
    const transition = transitionOf(eventType);
    return {
        key: mapped?.key,
        transition,
        modifiers: {...modifiers, shift: modifiers.shift || (mapped?.shift ?? UNSHIFTED)},
        text: reportedText(transition, textField, keyCode, modifiers),
        eventTypeReported: isReported(eventType),
    };
}

export function readKittyFunctionalKeyReport(report: RegExpExecArray): KittyKeyReport {
    const [, number, modifierBits = NO_FIELD, eventType, final] = report;
    return {
        key: final === TILDE_FINAL ? KEY_BY_TILDE_NUMBER.get(Number.parseInt(number, DECIMAL)) : KEY_BY_LETTER_FINAL.get(final),
        transition: transitionOf(eventType),
        modifiers: modifiersOf(modifierBitsOf(modifierBits)),
        text: undefined,
        eventTypeReported: isReported(eventType),
    };
}
