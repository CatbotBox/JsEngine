import {isEmptyPlace, mostInPlace, weightOf} from "@jsengine/engine/items";
import type {ItemContainer, ItemKinds} from "@jsengine/engine/items";

const NO_LIMIT = 0;
const NONE = 0;
const WEIGHTLESS = 0;
const ROUNDING = 1e-6;

export function canCarry(bag: ItemContainer, kinds: ItemKinds, id: string, count: number): boolean {
    const kind = kinds.kindOf(id), most = mostInPlace(kind);
    if (bag.mostWeight > NO_LIMIT && weightOf(bag, kinds) + count * (kind?.weight ?? WEIGHTLESS) > bag.mostWeight + ROUNDING) return false;
    const room = Array.from({length: bag.placeCount}, (_, place) => bag.at(place)).reduce((sum, stack) => sum + (isEmptyPlace(stack) ? most : stack.kind === id ? most - stack.count : NONE), NONE);
    return room >= count;
}
