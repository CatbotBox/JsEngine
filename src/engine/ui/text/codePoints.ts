import {isControlCodePoint} from "./textBoundaries";
import {glyphColumnsOf} from "./textColumns";
import {HALF} from "../../math/units";

const SURROGATE_PAIR_MIN_CODE_POINT = 0x10000;
const SURROGATE_PAIR_LENGTH = 2;
const SINGLE_UNIT_LENGTH = 1;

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

export function columnsOfFirstCodePoints(text: string, count: number): number {
    let columns = 0;
    for (let i = 0, index = 0; i < text.length && index < count; index++) {
        const codePoint = text.codePointAt(i)!;
        columns += glyphColumnsOf(codePoint);
        i += codeUnitLength(codePoint);
    }
    return columns;
}

export function codeUnitOffsetAtColumn(text: string, column: number): number {
    let i = 0;
    for (let columns = 0; i < text.length && columns < column;) {
        const codePoint = text.codePointAt(i)!;
        columns += glyphColumnsOf(codePoint);
        i += codeUnitLength(codePoint);
    }
    return i;
}

export function columnsBefore(codePoints: readonly number[], index: number): number {
    let columns = 0;
    for (let i = 0; i < index; i++) columns += glyphColumnsOf(codePoints[i]);
    return columns;
}

export function boundaryNearColumn(codePoints: readonly number[], column: number): number {
    let start = 0;
    for (let i = 0; i < codePoints.length; i++) {
        const end = start + glyphColumnsOf(codePoints[i]);
        if (column < (start + end) * HALF) return i;
        start = end;
    }
    return codePoints.length;
}

export function glyphIndexAtColumn(codePoints: readonly number[], column: number): number {
    let end = 0;
    for (let i = 0; i < codePoints.length; i++) {
        end += glyphColumnsOf(codePoints[i]);
        if (column < end) return i;
    }
    return codePoints.length - 1;
}
