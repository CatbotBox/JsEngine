import type {Random} from "@jsengine/engine/math";
import {CONFIG_FILE} from "./configFile";
import {countOf, itemNamed, NO_ITEM} from "./goods";
import {pickedByWeight, pickedOf} from "./picking";
import {difficultyAt, NOT_LISTED} from "./runOptions";
import {isItemUnlocked, unlockedItemsOf, upgradeTotalsOf} from "./shopUpgrades";
import {DayNews} from "../generated/config";
import type {DailyEvent, KindWeight, ShopConfig, ShopState} from "../generated/config";

export const NO_EVENT = -1;

const NONE = 0;
const FEWEST_CUSTOMERS = 1;
const NEXT_DAY = 1;
const FULL_PRICE = 1;
const UNCHANGED_WEIGHT = 1;
const LEAST_RUSH_EXTRA_GOLD = 1;
const NO_KIND_WEIGHTS: readonly KindWeight[] = [];

export function eventOf(config: ShopConfig, state: ShopState): DailyEvent | undefined {
    return config.dailyEvents[state.event];
}

export function eventNamed(config: ShopConfig, name: string): number {
    return config.dailyEvents.findIndex(event => event.name === name);
}

export function customersPerDayOf(config: ShopConfig, state: ShopState): number {
    const base = difficultyAt(config, state.difficulty).customersPerDay;
    const eventCustomers = eventOf(config, state)?.customersPerDay ?? NONE;
    return Math.max(FEWEST_CUSTOMERS, base + upgradeTotalsOf(config, state).customersPerDay + eventCustomers);
}

export function highestPriceFactorOf(config: ShopConfig, state: ShopState, item: number): number {
    const eventFraction = eventOf(config, state)?.highestPriceFraction ?? NONE;
    const demandFraction = item === state.demandItem ? config.demandPriceFraction : NONE;
    return FULL_PRICE + upgradeTotalsOf(config, state).highestPriceFraction + eventFraction + demandFraction;
}

export function kindWeightOf(config: ShopConfig, state: ShopState, kind: number): number {
    const customerKind = config.customerKinds[kind];
    if (customerKind === undefined) return NONE;
    const factor = (eventOf(config, state)?.kindWeights ?? NO_KIND_WEIGHTS)
        .filter(kindWeight => kindWeight.kind === customerKind.name)
        .reduce((product, kindWeight) => product * kindWeight.factor, UNCHANGED_WEIGHT);
    return Math.max(NONE, customerKind.weight * factor);
}

function shortageFractionOf(config: ShopConfig, state: ShopState, item: number): number {
    return item === state.shortageItem ? eventOf(config, state)?.shortageCostFraction ?? NONE : NONE;
}

export function usualRestockCostOf(config: ShopConfig, state: ShopState, item: number): number {
    return Math.round((config.items[item]?.cost ?? NONE) * (FULL_PRICE + shortageFractionOf(config, state, item)));
}

export function isRushOrder(config: ShopConfig, state: ShopState, item: number): boolean {
    return item !== NO_ITEM && (state.stock[item] ?? NONE) < countOf(state.counterGoods, item) && config.rush.costFraction > NONE;
}

export function restockCostOf(config: ShopConfig, state: ShopState, item: number): number {
    const usualCost = usualRestockCostOf(config, state, item);
    if (!isRushOrder(config, state, item)) return usualCost;
    const rushCost = Math.round(config.items[item].cost * (FULL_PRICE + shortageFractionOf(config, state, item) + config.rush.costFraction));
    return Math.max(usualCost + LEAST_RUSH_EXTRA_GOLD, rushCost);
}

function quietNews(): DayNews {
    return Object.assign(new DayNews(), {event: NO_EVENT, demandItem: NO_ITEM, shortageItem: NO_ITEM});
}

export function rolledNewsFor(config: ShopConfig, state: ShopState, day: number, random: Random): DayNews {
    const news = quietNews(), event = day < config.firstEventDay ? undefined : pickedByWeight(config.dailyEvents, ({weight}) => weight, random);
    if (event === undefined) return news;
    const unlocked = unlockedItemsOf(config, state), named = event.demandItem === undefined ? NO_ITEM : itemNamed(config, event.demandItem);
    news.event = config.dailyEvents.indexOf(event);
    news.demandItem = named !== NO_ITEM && isItemUnlocked(config, state, named) ? named : pickedOf(unlocked, random);
    if (event.shortageCostFraction !== NONE) news.shortageItem = pickedOf(unlocked, random);
    return news;
}

export function startRolledDay(config: ShopConfig, state: ShopState, random: Random): void {
    Object.assign(state, state.tomorrow);
    state.tomorrow = rolledNewsFor(config, state, state.day + NEXT_DAY, random);
}

export function newsTextOf(config: ShopConfig, {event, demandItem, shortageItem}: Readonly<DayNews>): string {
    const parts = [`Tomorrow: ${config.dailyEvents[event]?.name ?? "nothing new"}`];
    if (demandItem !== NO_ITEM) parts.push(`${config.items[demandItem].name} wanted`);
    if (shortageItem !== NO_ITEM) parts.push(`${config.items[shortageItem].name} dear`);
    return `${parts.join(", ")}.`;
}

export function requireValidEvents(config: ShopConfig): void {
    if (config.dailyEvents.length !== NONE && !config.dailyEvents.some(event => event.weight > NONE)) {
        throw new Error(`${CONFIG_FILE}: no daily event has a weight above 0`);
    }
    for (const event of config.dailyEvents) {
        if (event.demandItem !== undefined && itemNamed(config, event.demandItem) === NOT_LISTED) {
            throw new Error(`${CONFIG_FILE}: daily event "${event.name}" wants "${event.demandItem}" in demand, which is not in items`);
        }
        for (const kindWeight of event.kindWeights) {
            if (!config.customerKinds.some(kind => kind.name === kindWeight.kind)) {
                throw new Error(`${CONFIG_FILE}: daily event "${event.name}" weights "${kindWeight.kind}", which is not in customerKinds`);
            }
        }
    }
}
