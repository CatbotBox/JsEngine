import type {Random} from "@jsengine/engine/math";
import {goodsCountOf, listPriceOf, stockOf, totalOver, unitsIn} from "./goods";
import {priceMannerOf} from "./manners";
import {amountIn, happens, pickedByWeight} from "./picking";
import {NO_REGULAR} from "./regulars";
import {highestPriceFactorOf} from "./shopEvents";
import {shelfCapacityOf, upgradeTotalsOf} from "./shopUpgrades";
import {Wince} from "../generated/resources";
import type {GoodsCount, ShopConfig, ShopPeople, ShopState, Visit} from "../generated/resources";

const NONE = 0;
const ONE = 1;
const FULL_PRICE = 1;

export const LEAST_GOLD = 1;

export interface Shop {
    readonly config: ShopConfig;
    readonly people: ShopPeople;
    readonly state: ShopState;
    readonly random: Random;
}

interface LotSize {
    readonly units: number;
    readonly secondItemChance: number;
    readonly mostListGold: number;
    readonly stockWeight?: number;
}

export function pickedLotOf({config, state, random}: Shop, items: readonly number[], {units, secondItemChance, mostListGold, stockWeight = NONE}: LotSize): GoodsCount[] {
    const weightOf = (item: number): number => (item === state.demandItem ? config.demandWeight : ONE) * (ONE + stockWeight * stockOf(state, item));
    const first = pickedByWeight(items, weightOf, random) ?? items[NONE], others = items.filter(item => item !== first), capacity = shelfCapacityOf(config, state);
    const second = others.length !== NONE && units > ONE && happens(secondItemChance, random) ? pickedByWeight(others, weightOf, random) : undefined;
    const goods = second === undefined ? [goodsCountOf(first)] : [goodsCountOf(first), goodsCountOf(second)];
    while (unitsIn(goods) < units) {
        const {price} = config.items[goods[NONE].item], open = goods.filter(({count}) => count < capacity);
        if (open.length === NONE || listPriceOf(config, goods) + price > mostListGold) break;
        open[random.indexBelow(open.length)].count++;
    }
    return goods;
}

export function limitOf({config, people, state, random}: Shop, visit: Visit, formFactor: number): number {
    const {limitFraction} = config.customerKinds[visit.kind], trustFactor = visit.regular === NO_REGULAR ? FULL_PRICE : people.trust.priceFactors[state.regulars[visit.regular].trust];
    const worthGold = totalOver(visit.goods, item => config.items[item].price * config.items[item].leeway * highestPriceFactorOf(config, state, item));
    const factor = amountIn(limitFraction, random) * amountIn(priceMannerOf(people, visit).limitFraction, random) * trustFactor * formFactor;
    return Math.max(LEAST_GOLD, Math.round(worthGold * factor));
}

export function openingOfferOf({config, people, state}: Shop, {goods, limit, regular}: Visit, openingFraction: number): number {
    const trusts = regular !== NO_REGULAR && state.regulars[regular].trust >= people.trust.newsFrom;
    const fairGold = trusts ? Math.floor(listPriceOf(config, goods) * people.trust.trustedOfferFraction) : NONE;
    return Math.min(limit, Math.max(LEAST_GOLD, fairGold, Math.round(limit * openingFraction)));
}

export function giveTries({config, state}: Shop, visit: Visit, tries: number): void {
    visit.patience = Math.max(ONE, tries + upgradeTotalsOf(config, state).patience);
    visit.startingPatience = visit.patience;
}

export function rollWince({people, state, random}: Shop, visit: Visit): void {
    if (state.day >= people.wincesFromDay && happens(priceMannerOf(people, visit).winceChance, random)) visit.wince = Wince.Coming;
}
