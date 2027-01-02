import type {ItemContainer} from "./itemContainer";
import {itemPhrase} from "./itemKinds";
import type {ItemKind, ItemKinds} from "./itemKinds";
import {isEmptyPlace} from "./itemStack";
import type {ReadonlyItemStack} from "./itemStack";

const NO_TEXT = "";

export interface ItemRow {
    readonly place: number;
    readonly placeName: string;
    readonly stackOrNone: ReadonlyItemStack | undefined;
    readonly kindOrNone: ItemKind | undefined;
    readonly text: string;
    readonly shareOfUsesLeft: number | undefined;
}

export function itemRows(container: ItemContainer, kinds: ItemKinds): readonly ItemRow[] {
    return container.places.map((stack, place): ItemRow => {
        const placeName = container.named[place]?.name ?? NO_TEXT;
        if (isEmptyPlace(stack)) return {place, placeName, stackOrNone: undefined, kindOrNone: undefined, text: NO_TEXT, shareOfUsesLeft: undefined};
        const kind = kinds.kindOf(stack.kind);
        return {place, placeName, stackOrNone: stack, kindOrNone: kind, text: itemPhrase(kinds, stack.kind, stack.count), shareOfUsesLeft: kind === undefined || kind.uses === 0 ? undefined : stack.usesLeft / kind.uses};
    });
}
