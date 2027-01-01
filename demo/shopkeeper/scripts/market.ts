import type {Random} from "@jsengine/engine/math";
import {amountIn, pickedByWeight} from "./picking";
import {eventOf} from "./shopEvents";
import {ShopPhase} from "../generated/resources";
import type {ShopConfig, ShopState} from "../generated/resources";

const NONE = 0;
const FULL_PRICE = 1;
const LEAST_GOLD = 1;

export const MarketPrice = {
    Cheap: "cheap",
    Usual: "usual",
    Dear: "dear",
} as const;

export type MarketPrice = typeof MarketPrice[keyof typeof MarketPrice];

export function rolledMarketOf({items, market}: ShopConfig, random: Random): number[] {
    const ranges = [market.cheap, market.usual, market.dear];
    return items.map(({cost}) => {
        const range = pickedByWeight(ranges, ({chance}) => chance, random) ?? market.usual;
        return Math.max(LEAST_GOLD, Math.round(cost * amountIn(range, random)));
    });
}

export function usualCostOf(config: ShopConfig, item: number): number {
    return config.items[item]?.cost ?? NONE;
}

export function marketCostOf(config: ShopConfig, state: ShopState, item: number): number {
    return state.marketGold[item] ?? usualCostOf(config, item);
}

export function marketPriceOf(config: ShopConfig, state: ShopState, item: number): MarketPrice {
    const difference = marketCostOf(config, state, item) - usualCostOf(config, item);
    return difference === NONE ? MarketPrice.Usual : difference < NONE ? MarketPrice.Cheap : MarketPrice.Dear;
}

export function deliveryCostOf(config: ShopConfig, state: ShopState, item: number): number {
    const marketGold = marketCostOf(config, state, item), eventFraction = eventOf(config, state)?.deliveryCostFraction ?? NONE;
    return Math.max(marketGold + LEAST_GOLD, Math.round(marketGold * (FULL_PRICE + config.delivery.costFraction + eventFraction)));
}

export function restockCostOf(config: ShopConfig, state: ShopState, item: number): number {
    return state.phase === ShopPhase.Morning ? marketCostOf(config, state, item) : deliveryCostOf(config, state, item);
}
