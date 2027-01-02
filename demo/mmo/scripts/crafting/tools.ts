import {isEmptyPlace} from "@jsengine/engine/items";
import type {ItemContainer, ItemKinds, ItemRefusal, Items, ReadonlyItemStack, WornItems} from "@jsengine/engine/items";

export const WornPlace = {
    Hand: "hand",
    Clothes: "clothes",
    Shoes: "shoes",
} as const;

export type WornPlace = typeof WornPlace[keyof typeof WornPlace];

export const BASIC = "basic";

const DONE = undefined;

export interface Belongings {
    readonly bag: ItemContainer;
    readonly worn: WornItems;
}

export function wornAt(worn: WornItems, place: WornPlace): ReadonlyItemStack {
    return worn.at(worn.placeNamed(place));
}

export function isBasic(kinds: ItemKinds, {kind}: ReadonlyItemStack): boolean {
    return kinds.kindOf(kind)?.tags.includes(BASIC) === true;
}

function putAway(items: Items, kinds: ItemKinds, {bag, worn}: Belongings, place: number): ItemRefusal | undefined {
    const held = worn.at(place);
    if (isEmptyPlace(held)) return DONE;
    return isBasic(kinds, held) ? items.useUpAt(worn, place) : items.move({from: worn, place, to: bag});
}

export function takeBasicTool(items: Items, kinds: ItemKinds, belongings: Belongings, kind: string): ItemRefusal | undefined {
    const {worn} = belongings;
    return items.together(() => putAway(items, kinds, belongings, worn.placeNamed(WornPlace.Hand)) ?? items.make(worn, {kind, count: 1}));
}

export function putOn(items: Items, {bag, worn}: Belongings, place: number, wornPlace: WornPlace): ItemRefusal | undefined {
    return items.move({from: bag, place, to: worn, toPlace: worn.placeNamed(wornPlace)});
}

export function wearAll(items: Items, worn: WornItems): ItemRefusal | undefined {
    return items.together(() => {
        for (let place = 0; place < worn.placeCount; place++) {
            const refusal = isEmptyPlace(worn.at(place)) ? DONE : items.wear(worn, place);
            if (refusal !== DONE) return refusal;
        }
        return DONE;
    });
}
