import {isControlCodePoint} from "./textBoundaries";

const SURROGATE_PAIR_MIN_CODE_POINT = 0x10000;
const SURROGATE_PAIR_LENGTH = 2;
const SINGLE_UNIT_LENGTH = 1;
const CODE_POINTS_AT_ONCE = 1024;

export function codeUnitLength(codePoint: number): number {
    return codePoint >= SURROGATE_PAIR_MIN_CODE_POINT ? SURROGATE_PAIR_LENGTH : SINGLE_UNIT_LENGTH;
}

export function storeCodePoints(text: string, into: number[]): void {
    into.length = 0;
    for (let i = 0; i < text.length;) {
        const codePoint = text.codePointAt(i)!;
        into.push(codePoint);
        i += codeUnitLength(codePoint);
    }
}

export function textOfCodePoints(codePoints: readonly number[], start: number, end: number): string {
    let text = "";
    for (let i = start; i < end; i += CODE_POINTS_AT_ONCE) text += String.fromCodePoint(...codePoints.slice(i, Math.min(i + CODE_POINTS_AT_ONCE, end)));
    return text;
}

export function insertableCodePoints(text: string): number[] {
    const codePoints: number[] = [];
    storeCodePoints(text, codePoints);
    return codePoints.filter(codePoint => !isControlCodePoint(codePoint));
}

export function replaceCodePoints(codePoints: number[], start: number, removed: number, inserted: readonly number[]): void {
    const tail = codePoints.splice(start);
    for (let i = 0; i < inserted.length; i++) codePoints.push(inserted[i]);
    for (let i = removed; i < tail.length; i++) codePoints.push(tail[i]);
}

export function codePointCount(text: string): number {
    let count = 0;
    for (let i = 0; i < text.length; count++) i += codeUnitLength(text.codePointAt(i)!);
    return count;
}

export function codeUnitOffsetAtIndex(text: string, index: number): number {
    let i = 0;
    for (let count = 0; i < text.length && count < index; count++) i += codeUnitLength(text.codePointAt(i)!);
    return i;
}
