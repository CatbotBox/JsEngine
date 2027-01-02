import type {PrivateComponentLayout} from "./privateLayout";
import {MalformedNetworkMessageError} from "./malformedNetworkMessageError";
import type {PlainValue} from "./privateValues";

export const PrivateNews = {
    Whole: 0,
    Change: 1,
    Forget: 2,
} as const;

export type PrivateNews = typeof PrivateNews[keyof typeof PrivateNews];

export interface PrivateEntry {
    readonly ghostId: number;
    readonly component: PrivateComponentLayout;
    readonly news: PrivateNews;
    readonly value: PlainValue;
}

const UTF8 = "utf-8";
const FATAL_ON_INVALID_UTF8 = {fatal: true};
const ENTRY_PARTS = 4;
const DOES_NOT_FIT = "a PrivateState message does not have its form";

export function encodedPrivateState(entries: readonly PrivateEntry[]): Uint8Array {
    return new TextEncoder().encode(JSON.stringify(entries.map(({ghostId, component, news, value}) => [ghostId, component.index, news, value])));
}

function isNews(value: unknown): value is PrivateNews {
    return value === PrivateNews.Whole || value === PrivateNews.Change || value === PrivateNews.Forget;
}

function parsed(payload: Uint8Array): unknown {
    try {
        return JSON.parse(new TextDecoder(UTF8, FATAL_ON_INVALID_UTF8).decode(payload));
    } catch {
        throw new MalformedNetworkMessageError(DOES_NOT_FIT);
    }
}

export function decodedPrivateState(payload: Uint8Array, components: readonly PrivateComponentLayout[]): PrivateEntry[] {
    const list = parsed(payload);
    if (!Array.isArray(list)) throw new MalformedNetworkMessageError(DOES_NOT_FIT);
    return list.map((entry: unknown): PrivateEntry => {
        if (!Array.isArray(entry) || entry.length !== ENTRY_PARTS) throw new MalformedNetworkMessageError(DOES_NOT_FIT);
        const [ghostId, index, news, value] = entry as [number, number, unknown, PlainValue], component = components[index];
        if (!Number.isInteger(ghostId) || component === undefined || !isNews(news)) throw new MalformedNetworkMessageError(DOES_NOT_FIT);
        return {ghostId, component, news, value};
    });
}
