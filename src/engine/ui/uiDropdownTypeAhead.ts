import {NO_DROPDOWN_SELECTION} from "./uiDropdownSelection";
import {NO_TYPED_PREFIX} from "./uiDropdownState";

export const TYPE_AHEAD_RESET_MS = 700;

const BLANK_TEXT = /^\s*$/;
const NEXT_OPTION = 1;
const SAME_OPTION = 0;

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

export function typeAheadMatch(options: readonly string[], prefix: string, current: number): number {
    const count = options.length;
    if (count === 0 || prefix.length === 0) return NO_DROPDOWN_SELECTION;
    const cycles = repeatsOneCharacter(prefix);
    const needle = cycles ? firstCharacterOf(prefix) : prefix;
    const startsAfterCurrent = cycles || current === NO_DROPDOWN_SELECTION;
    const start = current + (startsAfterCurrent ? NEXT_OPTION : SAME_OPTION);
    for (let step = 0; step < count; step++) {
        const index = ((start + step) % count + count) % count;
        if (options[index].toLowerCase().startsWith(needle)) return index;
    }
    return NO_DROPDOWN_SELECTION;
}
