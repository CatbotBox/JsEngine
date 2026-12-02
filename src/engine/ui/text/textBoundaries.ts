export const WORD_CLASS = 0;
export const SPACE_CLASS = 1;
export const OTHER_CLASS = 2;

const WORD_PATTERN = /[\p{L}\p{N}_]/u;
const SPACE_PATTERN = /\s/u;
const ASCII_END = 0x80;
const DIGIT_ZERO = 0x30;
const DIGIT_NINE = 0x39;
const UPPER_A = 0x41;
const UPPER_Z = 0x5a;
const LOWER_A = 0x61;
const LOWER_Z = 0x7a;
const UNDERSCORE = 0x5f;
const SPACE = 0x20;
const TAB = 0x09;
const CARRIAGE_RETURN = 0x0d;
const FIRST_PRINTABLE = 0x20;
const DELETE = 0x7f;
const LAST_C1_CONTROL = 0x9f;
const LINE_SEPARATOR = 0x2028;
const PARAGRAPH_SEPARATOR = 0x2029;

function isAsciiWord(codePoint: number): boolean {
    return (codePoint >= DIGIT_ZERO && codePoint <= DIGIT_NINE) || (codePoint >= UPPER_A && codePoint <= UPPER_Z)
        || (codePoint >= LOWER_A && codePoint <= LOWER_Z) || codePoint === UNDERSCORE;
}

function isAsciiSpace(codePoint: number): boolean {
    return codePoint === SPACE || (codePoint >= TAB && codePoint <= CARRIAGE_RETURN);
}

export function characterClassOf(codePoint: number): number {
    if (codePoint < ASCII_END) {
        if (isAsciiWord(codePoint)) return WORD_CLASS;
        return isAsciiSpace(codePoint) ? SPACE_CLASS : OTHER_CLASS;
    }
    const character = String.fromCodePoint(codePoint);
    if (WORD_PATTERN.test(character)) return WORD_CLASS;
    return SPACE_PATTERN.test(character) ? SPACE_CLASS : OTHER_CLASS;
}

export function isControlCodePoint(codePoint: number): boolean {
    return codePoint < FIRST_PRINTABLE || (codePoint >= DELETE && codePoint <= LAST_C1_CONTROL)
        || codePoint === LINE_SEPARATOR || codePoint === PARAGRAPH_SEPARATOR;
}

function isWord(codePoint: number): boolean {
    return characterClassOf(codePoint) === WORD_CLASS;
}

export function wordStartBefore(codePoints: readonly number[], index: number): number {
    let start = index;
    while (start > 0 && !isWord(codePoints[start - 1])) start--;
    while (start > 0 && isWord(codePoints[start - 1])) start--;
    return start;
}

export function wordEndAfter(codePoints: readonly number[], index: number): number {
    let end = index;
    while (end < codePoints.length && !isWord(codePoints[end])) end++;
    while (end < codePoints.length && isWord(codePoints[end])) end++;
    return end;
}

export function classRunStart(codePoints: readonly number[], index: number): number {
    const runClass = characterClassOf(codePoints[index]);
    let start = index;
    while (start > 0 && characterClassOf(codePoints[start - 1]) === runClass) start--;
    return start;
}

export function classRunEnd(codePoints: readonly number[], index: number): number {
    const runClass = characterClassOf(codePoints[index]);
    let end = index + 1;
    while (end < codePoints.length && characterClassOf(codePoints[end]) === runClass) end++;
    return end;
}
