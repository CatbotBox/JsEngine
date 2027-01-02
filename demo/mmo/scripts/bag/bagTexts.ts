import {isEmptyPlace, weightOf} from "@jsengine/engine/items";
import type {ItemKinds, ReadonlyItemStack} from "@jsengine/engine/items";
import type {BagTexts} from "../../generated/resources";
import type {Belongings} from "../crafting/tools";

const NO_TEXT = "";
const ONE = 1;
const NOT_WORN_OUT = 0;
const LEFT_PLACE = "{left}";
const MOST_PLACE = "{most}";
const PARTS_GAP = "  ";

function capitalised(text: string): string {
    return text.charAt(0).toUpperCase() + text.slice(ONE);
}

export function itemName(kinds: ItemKinds, {kind, count}: ReadonlyItemStack): string {
    const found = kinds.kindOf(kind);
    return capitalised(count === ONE ? found?.name ?? kind : `${count} ${found?.plural ?? kind}`);
}

export function aboutItem(kinds: ItemKinds, stack: ReadonlyItemStack, {uses, effects}: BagTexts): string {
    const kind = kinds.kindOf(stack.kind);
    if (isEmptyPlace(stack) || kind === undefined) return NO_TEXT;
    const wear = kind.uses === NOT_WORN_OUT ? [] : [uses.replace(LEFT_PLACE, String(stack.usesLeft)).replace(MOST_PLACE, String(kind.uses))];
    const given = effects.flatMap(({name, text}) => kind.numberOf(name) !== undefined ? [text.replace(LEFT_PLACE, String(kind.numberOf(name)))] : kind.abilities.includes(name) ? [text] : []);
    return [...wear, ...given].join(PARTS_GAP);
}

export function weightText({bag}: Belongings, kinds: ItemKinds, {weight}: BagTexts): string {
    return weight.replace(LEFT_PLACE, String(Math.round(weightOf(bag, kinds)))).replace(MOST_PLACE, String(bag.mostWeight));
}
