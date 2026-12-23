import {UNLIMITED_LENGTH} from "../ui/text/textLength";

export const NEXT_CHOICE = 1;
export const PREVIOUS_CHOICE = -1;
export const NO_RECENT_ADDRESS = -1;

const NOT_FOUND = -1;
const FIRST_INDEX = 0;
const ONE_CHARACTER = 1;

function wrapped(index: number, count: number): number {
    return (index % count + count) % count;
}

function startIndexFor(step: number, count: number): number {
    return step > 0 ? FIRST_INDEX : count - ONE_CHARACTER;
}

export function withLastCharacterStepped(text: string, characters: string, step: number): string {
    if (characters.length === 0) return text;
    if (text === "") return characters[startIndexFor(step, characters.length)];
    const index = characters.indexOf(text[text.length - ONE_CHARACTER]);
    const next = index === NOT_FOUND ? startIndexFor(step, characters.length) : wrapped(index + step, characters.length);
    return text.slice(0, -ONE_CHARACTER) + characters[next];
}

export function withCharacterAdded(text: string, characters: string, maxLength: number): string {
    const full = maxLength !== UNLIMITED_LENGTH && text.length >= maxLength;
    if (characters.length === 0 || full) return text;
    return text + characters[FIRST_INDEX];
}

export function withLastCharacterRemoved(text: string): string {
    return text.slice(0, -ONE_CHARACTER);
}

export function steppedRecentIndex(index: number, count: number, step: number): number {
    if (count === 0) return NO_RECENT_ADDRESS;
    if (index === NO_RECENT_ADDRESS) return startIndexFor(step, count);
    return wrapped(index + step, count);
}
