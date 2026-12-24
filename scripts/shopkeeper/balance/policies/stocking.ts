import {MarketPrice} from "../../../../demo/shopkeeper/scripts/market";
import type {ItemView, ShopView} from "../shopView";

const NONE = 0;
const ONE = 1;
const NEXT_DAY = 1;
const TWO_DAYS = 2;
const ITEMS_PER_VISIT = 1.4;
const WANTED_EXTRA_UNITS = 2;
const CHEAP_DAYS = 3;
const DEAR_DAYS = 0.5;

const ARITHMETIC_UNITS: Readonly<Record<MarketPrice, number>> = {[MarketPrice.Cheap]: 3, [MarketPrice.Usual]: 2, [MarketPrice.Dear]: 1};

export function arithmeticUnits({marketPrice}: ItemView, view: ShopView): number {
    return Math.min(view.shelfCapacity, ARITHMETIC_UNITS[marketPrice]);
}

function unitsForSales({marketPrice, item}: ItemView, view: ShopView): number {
    const soldPerDay = view.customersToday * ITEMS_PER_VISIT / view.items().length, days = marketPrice === MarketPrice.Cheap ? CHEAP_DAYS : marketPrice === MarketPrice.Dear ? DEAR_DAYS : ONE;
    return Math.ceil(soldPerDay * days) + (item === view.rumouredItem ? WANTED_EXTRA_UNITS : NONE);
}

export function plannedUnits(item: ItemView, view: ShopView): number {
    const dueToday = view.unitsDueBy(item.item, NONE), dueSoon = view.unitsDueBy(item.item, item.marketPrice === MarketPrice.Dear ? NEXT_DAY : TWO_DAYS);
    return Math.min(view.shelfCapacity, Math.max(view.unitsInspected, dueToday, Math.min(view.shelfCapacity, dueSoon + (dueSoon === NONE ? unitsForSales(item, view) : ONE))));
}

export function bestStocked(view: ShopView, unitsOf: (item: ItemView, view: ShopView) => number): number | undefined {
    const wanted = view.items().filter(item => item.stock - item.lotUnits < unitsOf(item, view) && item.stock < view.shelfCapacity && view.gold - item.restockCost >= view.rentTonight);
    wanted.sort((left, right) => left.stock - right.stock || left.restockCost - right.restockCost);
    return wanted[NONE]?.item;
}
