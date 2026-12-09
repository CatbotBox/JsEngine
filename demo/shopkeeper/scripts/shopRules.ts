import type {World} from "@jsengine/engine/core";
import {DataAssets, dataAssetPathOf} from "@jsengine/engine/scene";
import type {Customer} from "./components";
import {forgetSavedShop, saveShop} from "./shopSave";
import {playShopSound} from "./shopSounds";
import {ShopConfig, ShopPhase, ShopState} from "../generated/config";

const STATE_FILE = "assets/state.asset.json";
const FIRST_DAY = 1;
const NONE = 0;
const ONE = 1;

export const AskOutcome = {
    Sold: "sold",
    Raised: "raised",
    WalkedOut: "walkedOut",
} as const;

export type AskOutcome = typeof AskOutcome[keyof typeof AskOutcome];

export interface DaySummary {
    readonly title: string;
    readonly text: string;
    readonly buttonLabel: string;
    readonly startsOver: boolean;
}

export function itemName(world: World, item: number): string {
    return world.resources.get(ShopConfig).items[item]?.name ?? "";
}

export function stockOf(state: ShopState, item: number): number {
    return state.stock[item] ?? NONE;
}

export function rentDueOn(config: ShopConfig, day: number): number {
    return config.rent.firstDayGold + config.rent.risePerDayGold * (day - FIRST_DAY);
}

export function record(world: World, line: string): void {
    const state = world.resources.get(ShopState), ledgerLength = world.resources.get(ShopConfig).ledgerLength;
    state.message = line;
    state.ledger = [...state.ledger, line].slice(-ledgerLength);
}

function withStockChanged(stock: readonly number[], item: number, change: number): number[] {
    return stock.map((count, index) => index === item ? count + change : count);
}

export function sellItem(world: World, item: number, priceGold: number): void {
    const state = world.resources.get(ShopState);
    state.stock = withStockChanged(state.stock, item, -ONE);
    state.gold += priceGold;
    state.salesToday++;
    state.earnedToday += priceGold;
    record(world, `Sold ${itemName(world, item)} for ${priceGold}g.`);
    playShopSound(world, world.resources.get(ShopConfig).sounds.sale);
    saveShop(world);
}

export function askCustomer(world: World, customer: Customer, askGold: number): AskOutcome {
    if (askGold <= customer.highestPrice) {
        sellItem(world, customer.item, askGold);
        return AskOutcome.Sold;
    }
    const sounds = world.resources.get(ShopConfig).sounds;
    customer.patience--;
    if (customer.patience <= NONE) {
        record(world, `Asked ${askGold}g for ${itemName(world, customer.item)}; the customer walked out.`);
        playShopSound(world, sounds.walkOut);
        return AskOutcome.WalkedOut;
    }
    const raise = world.resources.get(ShopConfig).haggle.offerRaiseFraction;
    customer.offer = Math.min(customer.highestPrice, Math.max(customer.offer + ONE, Math.round(customer.offer + (customer.highestPrice - customer.offer) * raise)));
    customer.reply = `"${askGold}g? Too steep. I could do ${customer.offer}g."`;
    playShopSound(world, sounds.haggle);
    return AskOutcome.Raised;
}

export function refuseCustomer(world: World, customer: Customer): void {
    const state = world.resources.get(ShopState), name = itemName(world, customer.item);
    record(world, stockOf(state, customer.item) > NONE ? `Turned down ${customer.offer}g for ${name}.` : `Missed a sale: no ${name} on the shelf.`);
    playShopSound(world, world.resources.get(ShopConfig).sounds.walkOut);
}

export function buyStock(world: World, item: number): void {
    const config = world.resources.get(ShopConfig), state = world.resources.get(ShopState);
    const shopItem = config.items[item];
    if (shopItem === undefined) return;
    if (stockOf(state, item) >= config.shelfCapacity) {
        state.message = `The ${shopItem.name} shelf is full (${config.shelfCapacity}).`;
        return;
    }
    if (state.gold < shopItem.cost) {
        state.message = `Not enough gold for ${shopItem.name} (${shopItem.cost}g).`;
        return;
    }
    state.gold -= shopItem.cost;
    state.spentToday += shopItem.cost;
    state.stock = withStockChanged(state.stock, item, ONE);
    record(world, `Bought ${shopItem.name} for ${shopItem.cost}g.`);
    playShopSound(world, config.sounds.restock);
    saveShop(world);
}

export function closeDay(world: World): void {
    const config = world.resources.get(ShopConfig), state = world.resources.get(ShopState);
    const rent = rentDueOn(config, state.day);
    if (state.gold < rent) {
        state.phase = ShopPhase.Bankrupt;
        state.message = `Rent was ${rent}g and you had ${state.gold}g. The shop closes.`;
        playShopSound(world, config.sounds.bankrupt);
        forgetSavedShop(world);
        return;
    }
    state.gold -= rent;
    state.rentPaid = rent;
    state.phase = ShopPhase.DayOver;
    record(world, `Paid ${rent}g rent.`);
    playShopSound(world, config.sounds.dayOver);
    saveShop(world);
}

export function openNextDay(world: World): void {
    const state = world.resources.get(ShopState);
    if (state.phase !== ShopPhase.DayOver) return;
    state.day++;
    state.customersServed = NONE;
    state.salesToday = NONE;
    state.earnedToday = NONE;
    state.spentToday = NONE;
    state.rentPaid = NONE;
    state.ledger = [];
    state.phase = ShopPhase.Waiting;
    state.message = `Day ${state.day}: rent tonight is ${rentDueOn(world.resources.get(ShopConfig), state.day)}g.`;
    saveShop(world);
}

export function startOver(world: World): void {
    const path = dataAssetPathOf(world.resources.get(ShopState));
    if (path === undefined || world.resources.get(DataAssets).reload(path) === undefined) {
        throw new Error(`ShopState has no starting values to reload: load it from ${STATE_FILE} through "resources" in jsengine.project.json`);
    }
    forgetSavedShop(world);
}

export function daySummaryOf(world: World): DaySummary {
    const state = world.resources.get(ShopState);
    const takings = `Sales: ${state.salesToday}   Earned: ${state.earnedToday}g   Restocking: ${state.spentToday}g`;
    if (state.phase === ShopPhase.Bankrupt) {
        return {
            title: `Day ${state.day}: bankrupt`,
            text: `${takings}\nRent due: ${rentDueOn(world.resources.get(ShopConfig), state.day)}g   Gold: ${state.gold}g`,
            buttonLabel: " Start a new shop ",
            startsOver: true,
        };
    }
    return {
        title: `Day ${state.day} is over`,
        text: `${takings}\nRent paid: ${state.rentPaid}g   Gold left: ${state.gold}g`,
        buttonLabel: " Open the next day ",
        startsOver: false,
    };
}
