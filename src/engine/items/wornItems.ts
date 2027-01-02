import type {ItemKind, ItemKinds} from "./itemKinds";
import type {ItemContainer} from "./itemContainer";
import {isEmptyPlace} from "./itemStack";

const NONE = 0;

function kindsIn({places}: ItemContainer, kinds: ItemKinds): readonly ItemKind[] {
    return places.flatMap(stack => isEmptyPlace(stack) ? [] : kinds.kindOf(stack.kind) ?? []);
}

export function itemNumberSum(container: ItemContainer, kinds: ItemKinds, name: string): number {
    return kindsIn(container, kinds).reduce((sum, kind) => sum + (kind.numberOf(name) ?? NONE), NONE);
}

export function itemAbilities(container: ItemContainer, kinds: ItemKinds): readonly string[] {
    return [...new Set(kindsIn(container, kinds).flatMap(({abilities}) => abilities))];
}

export function weightOf({places}: Pick<ItemContainer, "places">, kinds: ItemKinds): number {
    return places.reduce((sum, {kind, count}) => count === NONE ? sum : sum + count * (kinds.kindOf(kind)?.weight ?? NONE), NONE);
}
