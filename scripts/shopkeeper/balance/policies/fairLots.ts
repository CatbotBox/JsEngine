import type {GoldRange} from "../../../../demo/shopkeeper/scripts/townFair";
import type {GoodsCount} from "../../../../demo/shopkeeper/generated/resources";
import type {ItemView, ShopView, UpgradeView} from "../shopView";
import {goldEarnedPerDay} from "./investment";
import type {SalesLog} from "./salesLog";

const NONE = 0;
const ONE = 1;
const HALF = 0.5;
const TWICE = 2;
const LEAST_GOLD = 1;
const RETURNED_WORTH = 0.9;
const SHARE_OF_LOWER_BID = 1 / 3;
const LONE_BIDDER_CHANCE = 0.5;

export interface LotPlan {
    readonly item: number;
    readonly count: number;
    readonly lowestGold: number;
}

interface LotPrice {
    readonly lowestGold: number;
    readonly expectedGold: number;
}

interface PlannedLot extends LotPlan {
    readonly profit: number;
}

export function middleOf({lowest, highest}: GoldRange): number {
    return Math.round((lowest + highest) * HALF);
}

export function favouriteLot(view: ShopView, onlyItemOrNullForAny: number | null, lowestGoldOf: (lot: GoodsCount) => number): LotPlan | undefined {
    const listGoldOf = ({item, count}: GoodsCount): number => view.item(item).listPrice * count;
    const [dearest] = view.largestLots()
        .filter(({item}) => onlyItemOrNullForAny === null ? view.fairCrowdLooksFor(item, view.day) : item === onlyItemOrNullForAny)
        .sort((left, right) => listGoldOf(right) - listGoldOf(left));
    return dearest === undefined ? undefined : {item: dearest.item, count: dearest.count, lowestGold: Math.max(LEAST_GOLD, lowestGoldOf(dearest))};
}

function bestPriceIn({lowest, highest}: GoldRange, returnedGold: number): LotPrice {
    const lowestGold = Math.max(LEAST_GOLD, lowest, Math.min(highest, Math.round((highest + returnedGold) * HALF)));
    const belowChance = highest <= lowest ? NONE : (lowestGold - lowest) / (highest - lowest), aboveChance = ONE - belowChance;
    const goldFromOne = returnedGold * belowChance + lowestGold * aboveChance;
    const goldFromTwo = returnedGold * belowChance ** TWICE + lowestGold * TWICE * belowChance * aboveChance + (lowestGold + (highest - lowestGold) * SHARE_OF_LOWER_BID) * aboveChance ** TWICE;
    return {lowestGold, expectedGold: goldFromOne * LONE_BIDDER_CHANCE + goldFromTwo * (ONE - LONE_BIDDER_CHANCE)};
}

function plannedLot(view: ShopView, day: number, {item, usualRestockCost}: ItemView, count: number, unitCost: number): PlannedLot {
    const {lowestGold, expectedGold} = bestPriceIn(view.lastYearGold({item, count}, day), usualRestockCost * count * RETURNED_WORTH);
    return {item, count, lowestGold, profit: expectedGold - unitCost * count};
}

export function mostProfitableLot(view: ShopView, onlyItemOrNullForAny: number | null): LotPlan | undefined {
    const spendableGold = Math.max(NONE, view.gold - view.rentTonight);
    const [best] = view.everyItem().filter(({item}) => onlyItemOrNullForAny === null || item === onlyItemOrNullForAny).flatMap(shown => {
        const {item, stock, restockCost} = shown, buyable = view.isUnlocked(item) ? Math.floor(spendableGold / restockCost) : NONE;
        const kept = Math.max(view.unitsInspected, view.unitsDueBy(item, NONE)), units = Math.min(stock + buyable, Math.max(stock, view.shelfCapacity)) - kept;
        return units < ONE ? [] : [plannedLot(view, view.day, shown, view.mostInLot(item, units), restockCost)];
    }).sort((left, right) => right.profit - left.profit);
    return best === undefined || best.profit <= NONE ? undefined : best;
}

export function upgradePaidByLot(view: ShopView, log: SalesLog, offered: readonly UpgradeView[], name: string): number | undefined {
    const offer = offered.find(({upgrade}) => upgrade.name === name), goldPerDay = goldEarnedPerDay(view, log);
    if (offer === undefined) return undefined;
    const {index, upgrade: {cost}, unlocks} = offer;
    const pays = view.fairDaysAhead().some(day => {
        const daysBefore = day - view.day - ONE, spendableGold = view.gold - cost - view.rentTomorrow + goldPerDay * daysBefore;
        if (view.gold + goldPerDay * daysBefore >= view.deedGold || view.gold < cost + view.rentTomorrow) return false;
        return unlocks.some(({item, restockCost}) => {
            const units = Math.min(view.shelfCapacity, Math.floor(spendableGold / restockCost));
            return units >= ONE && view.fairCrowdLooksFor(item, day) && plannedLot(view, day, view.item(item), view.mostInLot(item, units), restockCost).profit >= cost;
        });
    });
    return pays ? index : undefined;
}
