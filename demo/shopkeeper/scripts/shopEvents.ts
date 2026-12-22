import type {Random} from "@jsengine/engine/math";
import {CONFIG_FILE} from "./configFile";
import {difficultyAt, NOT_LISTED} from "./runOptions";
import {isItemUnlocked, unlockedItemsOf, upgradeTotalsOf} from "./shopUpgrades";
import type {DailyEvent, KindWeight, ShopConfig, ShopState} from "../generated/config";

export const NO_EVENT = -1;
export const NO_ITEM = -1;

const NONE = 0;
const FEWEST_CUSTOMERS = 1;
const FULL_PRICE = 1;
const UNCHANGED_WEIGHT = 1;
const LAST_OFFSET = 1;
const LEAST_RUSH_EXTRA_GOLD = 1;
const NO_KIND_WEIGHTS: readonly KindWeight[] = [];

export function eventOf(config: ShopConfig, state: ShopState): DailyEvent | undefined {
    return config.dailyEvents[state.event];
}

export function eventNamed(config: ShopConfig, name: string): number {
    return config.dailyEvents.findIndex(event => event.name === name);
}

export function itemNamed(config: ShopConfig, name: string): number {
    return config.items.findIndex(item => item.name === name);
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
    return item !== NO_ITEM && item === state.counterItem && (state.stock[item] ?? NONE) === NONE && config.rush.costFraction > NONE;
}

export function restockCostOf(config: ShopConfig, state: ShopState, item: number): number {
    const usualCost = usualRestockCostOf(config, state, item);
    if (!isRushOrder(config, state, item)) return usualCost;
    const rushCost = Math.round(config.items[item].cost * (FULL_PRICE + shortageFractionOf(config, state, item) + config.rush.costFraction));
    return Math.max(usualCost + LEAST_RUSH_EXTRA_GOLD, rushCost);
}

function pickedEventOf(config: ShopConfig, random: Random): number {
    const events = config.dailyEvents;
    const totalWeight = events.reduce((total, event) => total + Math.max(NONE, event.weight), NONE);
    let remainingWeight = random.next() * totalWeight;
    for (let event = 0; event < events.length; event++) {
        remainingWeight -= Math.max(NONE, events[event].weight);
        if (remainingWeight < NONE) return event;
    }
    return events.length - LAST_OFFSET;
}

function pickedItemOf(unlocked: readonly number[], random: Random): number {
    return unlocked.length === NONE ? NO_ITEM : unlocked[random.indexBelow(unlocked.length)];
}

export function clearDay(state: ShopState): void {
    state.event = NO_EVENT;
    state.demandItem = NO_ITEM;
    state.shortageItem = NO_ITEM;
}

export function rollDay(config: ShopConfig, state: ShopState, random: Random): void {
    clearDay(state);
    if (state.day < config.firstEventDay || config.dailyEvents.length === NONE) return;
    state.event = pickedEventOf(config, random);
    const event = config.dailyEvents[state.event], unlocked = unlockedItemsOf(config, state);
    const named = event.demandItem === undefined ? NO_ITEM : itemNamed(config, event.demandItem);
    state.demandItem = named !== NO_ITEM && isItemUnlocked(config, state, named) ? named : pickedItemOf(unlocked, random);
    if (event.shortageCostFraction !== NONE) state.shortageItem = pickedItemOf(unlocked, random);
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
