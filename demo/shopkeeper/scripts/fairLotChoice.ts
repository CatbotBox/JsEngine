import {wrappedIndex} from "@jsengine/engine/math";
import {LotRow} from "./components";
import {listPriceOf, NO_ITEM} from "./goods";
import {largestLotsOf, lastYearGoldOf, lotOnShelfOf} from "./townFair";
import type {FairLot, GoodsCount, ShopConfig, ShopPeople, ShopState} from "../generated/resources";

const FIRST = 0;
const NONE = 0;
const ONE = 1;
const LEAST_UNITS = 1;
const LEAST_GOLD = 1;
const HALF = 0.5;

export type LotChoice = Pick<Readonly<FairLot>, "item" | "count" | "lowestGold">;

export interface LotReach {
    readonly lower: boolean;
    readonly higher: boolean;
}

function clamped(value: number, lowest: number, highest: number): number {
    return Math.min(highest, Math.max(lowest, value));
}

function priceStepOf(config: ShopConfig, {fair: {lotPage: {priceSteps, listPriceShare}}}: ShopPeople, goods: Readonly<GoodsCount>): number {
    const wanted = listPriceOf(config, [goods]) * listPriceShare;
    return priceSteps.reduce((nearest, step) => Math.abs(step - wanted) < Math.abs(nearest - wanted) ? step : nearest);
}

function highestPriceOf(config: ShopConfig, {fair: {lotPage}}: ShopPeople, goods: Readonly<GoodsCount>): number {
    return Math.round(listPriceOf(config, [goods]) * lotPage.mostPriceFraction);
}

function middlePriceOf(config: ShopConfig, people: ShopPeople, state: ShopState, goods: Readonly<GoodsCount>): number {
    const range = lastYearGoldOf(config, people, state, state.day, goods), step = priceStepOf(config, people, goods);
    return range === undefined ? LEAST_GOLD : Math.max(LEAST_GOLD, Math.round((range.lowest + range.highest) * HALF / step) * step);
}

function freshChoice(config: ShopConfig, people: ShopPeople, state: ShopState, {item, count}: Readonly<GoodsCount>): LotChoice {
    return {item, count, lowestGold: middlePriceOf(config, people, state, {item, count})};
}

export function openingChoiceOf(config: ShopConfig, people: ShopPeople, state: ShopState): LotChoice | undefined {
    const first = largestLotsOf(config, people, state)[FIRST];
    return lotOnShelfOf(config, people, state) ?? (first === undefined ? undefined : freshChoice(config, people, state, first));
}

function steppedPrice(gold: number, stepGold: number, steps: number): number {
    return (steps > NONE ? Math.floor(gold / stepGold) : Math.ceil(gold / stepGold)) * stepGold + steps * stepGold;
}

export function changedChoice(config: ShopConfig, people: ShopPeople, state: ShopState, choice: LotChoice, row: LotRow, steps: number): LotChoice {
    const lots = largestLotsOf(config, people, state), shown = lots.findIndex(({item}) => item === choice.item);
    if (shown === NO_ITEM) return choice;
    if (row === LotRow.Price) {
        const lowestGold = clamped(steppedPrice(choice.lowestGold, priceStepOf(config, people, choice), steps), LEAST_GOLD, highestPriceOf(config, people, choice));
        return lowestGold === choice.lowestGold ? choice : {...choice, lowestGold};
    }
    const goods = row === LotRow.Goods ? lots[wrappedIndex(shown + steps, lots.length)] : {item: choice.item, count: clamped(choice.count + steps, LEAST_UNITS, lots[shown].count)};
    return goods.item === choice.item && goods.count === choice.count ? choice : freshChoice(config, people, state, goods);
}

export function reachOf(config: ShopConfig, people: ShopPeople, state: ShopState, choice: LotChoice, row: LotRow): LotReach {
    return {lower: changedChoice(config, people, state, choice, row, -ONE) !== choice, higher: changedChoice(config, people, state, choice, row, ONE) !== choice};
}
