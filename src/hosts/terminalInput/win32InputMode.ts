import type {Modifiers} from "../../engine/input";
import {isPrintableCodePoint, modifiersAllowText} from "./keyReport";
import type {KeyReport} from "./keyReport";
import {KEY_BY_VIRTUAL_KEY} from "./win32VirtualKeys";

const CSI = "\x1b[";
const WIN32_INPUT_MODE = "?9001";

export const ENABLE_WIN32_INPUT_MODE = `${CSI}${WIN32_INPUT_MODE}h`;
export const DISABLE_WIN32_INPUT_MODE = `${CSI}${WIN32_INPUT_MODE}l`;

export const WIN32_KEY_REPORT = /\x1b\[(\d*(?:;\d*)*)_/y;

const DECIMAL = 10;
const FIELD_SEPARATOR = ";";
const NO_FIELD = "";
const VIRTUAL_KEY_FIELD = 0;
const UNICODE_CHARACTER_FIELD = 2;
const KEY_DOWN_FIELD = 3;
const CONTROL_KEY_STATE_FIELD = 4;
const REPEAT_COUNT_FIELD = 5;
const ABSENT_FIELD_VALUE = 0;
const ABSENT_REPEAT_COUNT = 1;
const MIN_REPEAT_COUNT = 1;
// The repeat count is a 16-bit field (KEY_EVENT_RECORD.wRepeatCount).
const MAX_REPEAT_COUNT = 0xffff;
const KEY_DOWN = 1;
const LAST_UTF16_CODE_UNIT = 0xffff;

const RIGHT_ALT_PRESSED = 0x1;
const LEFT_ALT_PRESSED = 0x2;
const RIGHT_CTRL_PRESSED = 0x4;
const LEFT_CTRL_PRESSED = 0x8;
const SHIFT_PRESSED = 0x10;

function modifiersOf(controlKeyState: number): Modifiers {
    return {
        ctrl: (controlKeyState & (LEFT_CTRL_PRESSED | RIGHT_CTRL_PRESSED)) !== 0,
        alt: (controlKeyState & (LEFT_ALT_PRESSED | RIGHT_ALT_PRESSED)) !== 0,
        shift: (controlKeyState & SHIFT_PRESSED) !== 0,
        meta: false,
    };
}

function typedText(character: number, modifiers: Modifiers, repeatCount: number): string | undefined {
    if (character > LAST_UTF16_CODE_UNIT || !isPrintableCodePoint(character) || !modifiersAllowText(modifiers)) return undefined;
    return String.fromCharCode(character).repeat(repeatCount);
}

export interface Win32KeyRecord {
    readonly virtualKey: number;
    readonly character: number;
    readonly down: boolean;
    readonly controlKeyState: number;
    readonly repeatCount: number;
}

export function readWin32KeyRecord(report: RegExpExecArray): Win32KeyRecord {
    const fields = report[1].split(FIELD_SEPARATOR);
    const field = (index: number, absent: number): number => {
        const value = Number.parseInt(fields[index] ?? NO_FIELD, DECIMAL);
        return Number.isNaN(value) ? absent : value;
    };
    return {
        virtualKey: field(VIRTUAL_KEY_FIELD, ABSENT_FIELD_VALUE),
        character: field(UNICODE_CHARACTER_FIELD, ABSENT_FIELD_VALUE),
        down: field(KEY_DOWN_FIELD, ABSENT_FIELD_VALUE) === KEY_DOWN,
        controlKeyState: field(CONTROL_KEY_STATE_FIELD, ABSENT_FIELD_VALUE),
        repeatCount: Math.min(Math.max(field(REPEAT_COUNT_FIELD, ABSENT_REPEAT_COUNT), MIN_REPEAT_COUNT), MAX_REPEAT_COUNT),
    };
}

export function win32KeyReportOf(record: Win32KeyRecord): KeyReport {
    const modifiers = modifiersOf(record.controlKeyState);
    return {
        key: KEY_BY_VIRTUAL_KEY.get(record.virtualKey),
        transition: record.down ? "press" : "release",
        modifiers,
        text: record.down ? typedText(record.character, modifiers, record.repeatCount) : undefined,
    };
}

export function readWin32KeyReport(report: RegExpExecArray): KeyReport {
    return win32KeyReportOf(readWin32KeyRecord(report));
}
