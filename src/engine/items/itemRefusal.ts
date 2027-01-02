import type {ItemKinds, ItemTexts} from "./itemKinds";
import {itemPhrase, textWithItems} from "./itemKinds";

export type ItemRefusalReason = keyof ItemTexts;

export interface ItemRefusal {
    readonly reason: ItemRefusalReason;
    readonly text: string;
}

const NO_PHRASE = "";

export function itemRefusal(kinds: ItemKinds, reason: ItemRefusalReason, kind?: string, count: number = 1): ItemRefusal {
    return {reason, text: textWithItems(kinds.texts[reason], kind === undefined ? NO_PHRASE : itemPhrase(kinds, kind, count))};
}
