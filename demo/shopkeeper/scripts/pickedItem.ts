import type {Entity, World} from "@jsengine/engine/core";
import {UiListSelection} from "@jsengine/engine/ui";
import {NO_ITEM} from "./goods";
import {soldItemsOf} from "./shopUpgrades";
import {ShopConfig, ShopState} from "../generated/resources";

const FIRST_SELECTED = 0;

export function pickedItemIn(world: World, stockList: Entity): number {
    const row = world.entityManager.getComponent<UiListSelection>(stockList, UiListSelection)?.selected[FIRST_SELECTED];
    return row === undefined ? NO_ITEM : soldItemsOf(world.resources.get(ShopConfig), world.resources.get(ShopState))[row] ?? NO_ITEM;
}
