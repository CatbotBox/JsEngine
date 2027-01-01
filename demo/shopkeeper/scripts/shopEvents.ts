import type {Random} from "@jsengine/engine/math";
import {CONFIG_FILE} from "./configFile";
import {itemNamed, NO_ITEM} from "./goods";
import {pickedByWeight, pickedOf} from "./picking";
import {difficultyAt, NOT_LISTED} from "./runOptions";
import {NO_SPECIAL, specialOn, specialToday} from "./specialDays";
import {isItemUnlocked, unlockedItemsOf, upgradeTotalsOf} from "./shopUpgrades";
import {isFairDay} from "./townFair";
import {DayNews} from "../generated/resources";
import type {DailyEvent, KindWeight, ShopConfig, ShopPeople, ShopState} from "../generated/resources";

export const NO_EVENT = -1;

const NONE = 0;
const FEWEST_CUSTOMERS = 1;
const NEXT_DAY = 1;
const FULL_PRICE = 1;
const UNCHANGED_WEIGHT = 1;
const SPECIAL_VISITORS = 1;
const NO_KIND_WEIGHTS: readonly KindWeight[] = [];

export function eventOf(config: ShopConfig, state: ShopState): DailyEvent | undefined {
    return config.dailyEvents[state.event];
}

export function eventNamed(config: ShopConfig, name: string): number {
    return config.dailyEvents.findIndex(event => event.name === name);
}

export function customersPerDayOf(config: ShopConfig, people: ShopPeople, state: ShopState): number {
    const base = difficultyAt(config, state.difficulty).customersPerDay;
    const eventCustomers = eventOf(config, state)?.customersPerDay ?? NONE;
    const atFair = isFairDay(people, state.day) ? people.fair.fewerCustomers : NONE, special = specialToday(people, state);
    const usual = base + upgradeTotalsOf(config, state).customersPerDay + eventCustomers + state.special.rivalCustomers - state.gossipCustomers - atFair;
    return special === undefined ? Math.max(FEWEST_CUSTOMERS, usual) : Math.max(FEWEST_CUSTOMERS, special.comesAfter, usual) + SPECIAL_VISITORS;
}

export function customersLostToGossip({gossip}: ShopConfig, {today}: ShopState): number {
    return Math.min(gossip.mostCustomers, Math.floor(today.stormedOut / gossip.stormsPerCustomer));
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

export function quietNews(): DayNews {
    return Object.assign(new DayNews(), {event: NO_EVENT, demandItem: NO_ITEM});
}

export function isQuiet({event, demandItem}: Readonly<DayNews>): boolean {
    return event === NO_EVENT && demandItem === NO_ITEM;
}

export function rolledNewsFor(config: ShopConfig, people: ShopPeople, state: ShopState, day: number, random: Random): DayNews {
    const news = quietNews(), unlocked = unlockedItemsOf(config, state);
    if (day < config.firstEventDay) return news;
    const event = specialOn(people, state, day) === NO_SPECIAL ? pickedByWeight(config.dailyEvents, ({weight}) => weight, random) : undefined;
    const named = event?.demandItem === undefined ? NO_ITEM : itemNamed(config, event.demandItem);
    if (event !== undefined) news.event = config.dailyEvents.indexOf(event);
    news.demandItem = named !== NO_ITEM && isItemUnlocked(config, state, named) ? named : pickedOf(unlocked, random);
    return news;
}

export function startRolledDay(config: ShopConfig, people: ShopPeople, state: ShopState, random: Random): void {
    Object.assign(state, state.tomorrow);
    state.tomorrow = rolledNewsFor(config, people, state, state.day + NEXT_DAY, random);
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
