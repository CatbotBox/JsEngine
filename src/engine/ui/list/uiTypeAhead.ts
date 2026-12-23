import {wrappedIndex} from "../../math/wrappedIndex";
import {NO_ROW_INDEX} from "./uiRowIndex";

export const TYPE_AHEAD_RESET_MS = 700;
export const NO_TYPED_PREFIX = "";

export type RowLabelAt = (index: number) => string;

const BLANK_TEXT = /^\s*$/;
const NEXT_ROW = 1;
const SAME_ROW = 0;

export function typeAheadLive(prefix: string, typedAtMs: number, nowMs: number): boolean {
    return prefix.length > 0 && nowMs - typedAtMs < TYPE_AHEAD_RESET_MS;
}

export function isBlankText(text: string): boolean {
    return BLANK_TEXT.test(text);
}

export function extendedPrefix(prefix: string, typedAtMs: number, nowMs: number, typed: string): string {
    return (typeAheadLive(prefix, typedAtMs, nowMs) ? prefix : NO_TYPED_PREFIX) + typed.toLowerCase();
}

function repeatsOneCharacter(prefix: string): boolean {
    const first = prefix.codePointAt(0);
    for (const character of prefix) {
        if (character.codePointAt(0) !== first) return false;
    }
    return true;
}

function firstCharacterOf(prefix: string): string {
    return String.fromCodePoint(prefix.codePointAt(0)!);
}

export function typeAheadMatchAmong(count: number, labelAt: RowLabelAt, prefix: string, current: number): number {
    if (count === 0 || prefix.length === 0) return NO_ROW_INDEX;
    const cycles = repeatsOneCharacter(prefix);
    const needle = cycles ? firstCharacterOf(prefix) : prefix;
    const startsAfterCurrent = cycles || current === NO_ROW_INDEX;
    const start = current + (startsAfterCurrent ? NEXT_ROW : SAME_ROW);
    for (let step = 0; step < count; step++) {
        const index = wrappedIndex(start + step, count);
        if (labelAt(index).toLowerCase().startsWith(needle)) return index;
    }
    return NO_ROW_INDEX;
}

export function typeAheadMatch(options: readonly string[], prefix: string, current: number): number {
    return typeAheadMatchAmong(options.length, index => options[index], prefix, current);
}
