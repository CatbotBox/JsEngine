import {itemKindsOf} from "@jsengine/engine/items";
import type {ItemRefusal, Items} from "@jsengine/engine/items";
import type {World} from "@jsengine/engine/core";
import {ItemId} from "../belongings/itemNames";
import type {Belongings} from "../crafting/tools";
import {WornPlace} from "../crafting/tools";

const NONE = 0;
const ONE_USE = 1;
const DONE = undefined;
const SCRAP_BONUS = "scrap";

export interface GatheredLoot {
    readonly scrap: number;
    readonly pieces: number;
}

export function scrapBonusOf(world: World, {worn}: Belongings): number {
    return itemKindsOf(world).kindOf(worn.at(worn.placeNamed(WornPlace.Hand)).kind)?.numberOf(SCRAP_BONUS) ?? NONE;
}

export function giveLoot(items: Items, {bag, worn}: Belongings, {scrap, pieces}: GatheredLoot): ItemRefusal | undefined {
    return items.together(() => items.make(bag, {kind: ItemId.Scrap, count: scrap})
        ?? (pieces === NONE ? DONE : items.make(bag, {kind: ItemId.PipePiece, count: pieces}))
        ?? items.wear(worn, worn.placeNamed(WornPlace.Hand), ONE_USE));
}
