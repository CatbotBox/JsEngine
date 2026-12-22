import type {World} from "@jsengine/engine/core";
import type {Random} from "@jsengine/engine/math";
import {DataAssets, dataAssetPathOf, requirePrefab} from "@jsengine/engine/scene";
import type {Customer} from "./components";
import {CONFIG_FILE} from "./configFile";
import {difficultyAt, difficultyOf} from "./runOptions";
import {showSalePopup} from "./salePopup";
import {addShopRecord, FIRST_RANK, NOT_RANKED, recordTableOf} from "./shopRecords";
import type {ShopRecordBook} from "./shopRecords";
import {forgetSavedShop, loadShopRecords, restoreSavedShop, saveShop, saveShopRecords} from "./shopSave";
import {playShopSound} from "./shopSounds";
import {ShopConfig, ShopPhase, ShopState} from "../generated/config";
import type {CustomerKind, Difficulty} from "../generated/config";

const STATE_FILE = "assets/state.asset.json";
const FIRST_DAY = 1;
const NONE = 0;
const ONE = 1;
const LOWEST_OFFER_GOLD = 1;
const NO_ITEM = -1;
const SALE_POPUP_PREFAB_FIELD = "salePopupPrefab";
const RANK_NUMBER_OFFSET = 1;

export const NO_RECORD = 0;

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

export function kindName(world: World, kind: number): string {
    return world.resources.get(ShopConfig).customerKinds[kind]?.name ?? "";
}

export function stockOf(state: ShopState, item: number): number {
    return state.stock[item] ?? NONE;
}

export function rentDueOn(difficulty: Difficulty, day: number): number {
    return difficulty.rent.firstDayGold + difficulty.rent.risePerDayGold * (day - FIRST_DAY);
}

export function signedGold(gold: number): string {
    return gold < NONE ? `${gold}` : `+${gold}`;
}

export function profitToday(state: ShopState): number {
    return state.earnedToday - state.spentToday - state.rentPaid;
}

export function record(world: World, line: string): void {
    const state = world.resources.get(ShopState), ledgerLength = world.resources.get(ShopConfig).ledgerLength;
    state.message = line;
    state.ledger = [...state.ledger, line].slice(-ledgerLength);
}

export function wantedItemsOf(config: ShopConfig, kind: CustomerKind): number[] {
    if (kind.wants.length === NONE) throw new Error(`${CONFIG_FILE}: customer kind "${kind.name}" wants no items`);
    return kind.wants.map(name => {
        const item = config.items.findIndex(shopItem => shopItem.name === name);
        if (item === NO_ITEM) throw new Error(`${CONFIG_FILE}: customer kind "${kind.name}" wants "${name}", which is not in items`);
        return item;
    });
}

export function requireValidCustomerKinds(config: ShopConfig): void {
    if (config.customerKinds.length === NONE) throw new Error(`${CONFIG_FILE}: customerKinds is empty`);
    if (!config.customerKinds.some(kind => kind.weight > NONE)) throw new Error(`${CONFIG_FILE}: no customer kind has a weight above 0`);
    for (const kind of config.customerKinds) wantedItemsOf(config, kind);
}

function pickedKindOf(config: ShopConfig, random: Random): number {
    const kinds = config.customerKinds;
    const totalWeight = kinds.reduce((total, kind) => total + Math.max(NONE, kind.weight), NONE);
    let remainingWeight = random.next() * totalWeight;
    for (let kind = 0; kind < kinds.length; kind++) {
        remainingWeight -= Math.max(NONE, kinds[kind].weight);
        if (remainingWeight < NONE) return kind;
    }
    return kinds.length - ONE;
}

export function rollCustomer(config: ShopConfig, random: Random, customer: Customer): CustomerKind {
    customer.kind = pickedKindOf(config, random);
    const kind = config.customerKinds[customer.kind];
    const wanted = wantedItemsOf(config, kind);
    customer.item = wanted[random.indexBelow(wanted.length)];
    const price = config.items[customer.item].price;
    customer.highestPrice = Math.max(LOWEST_OFFER_GOLD, Math.round(price * random.between(kind.limitFraction.lowest, kind.limitFraction.highest)));
    customer.offer = Math.min(customer.highestPrice, Math.max(LOWEST_OFFER_GOLD, Math.round(customer.highestPrice * random.between(kind.openingFraction.lowest, kind.openingFraction.highest))));
    customer.patience = kind.patience.fewest + random.indexBelow(kind.patience.most - kind.patience.fewest + ONE);
    customer.reply = "";
    customer.leaving = false;
    return kind;
}

function withStockChanged(stock: readonly number[], item: number, change: number): number[] {
    return stock.map((count, index) => index === item ? count + change : count);
}

export function sellItem(world: World, item: number, priceGold: number): void {
    const config = world.resources.get(ShopConfig), state = world.resources.get(ShopState);
    const margin = priceGold - (config.items[item]?.cost ?? NONE);
    state.stock = withStockChanged(state.stock, item, -ONE);
    state.gold += priceGold;
    state.salesToday++;
    state.earnedToday += priceGold;
    record(world, `Sold ${itemName(world, item)}: ${priceGold}g (${signedGold(margin)}).`);
    playShopSound(world, config.sounds.sale);
    showSalePopup(world, requirePrefab(config.salePopupPrefab, SALE_POPUP_PREFAB_FIELD, CONFIG_FILE), `${signedGold(priceGold)}g`);
    saveShop(world);
}

export function isCloseAsk(config: ShopConfig, customer: Customer, askGold: number): boolean {
    return askGold - customer.highestPrice <= Math.ceil(customer.highestPrice * config.haggle.closeFraction);
}

export function openingAskOf(config: ShopConfig, customer: Customer): number {
    return Math.max(config.items[customer.item]?.price ?? NONE, customer.offer + config.haggle.askStepGold);
}

export function askCustomer(world: World, customer: Customer, askGold: number): AskOutcome {
    if (askGold <= customer.highestPrice) {
        sellItem(world, customer.item, Math.max(askGold, customer.offer));
        return AskOutcome.Sold;
    }
    const config = world.resources.get(ShopConfig);
    customer.patience--;
    if (customer.patience <= NONE) {
        record(world, `Asked ${askGold}g for ${itemName(world, customer.item)}; the customer walked out.`);
        playShopSound(world, config.sounds.walkOut);
        return AskOutcome.WalkedOut;
    }
    const raise = config.haggle.offerRaiseFraction;
    customer.offer = Math.min(customer.highestPrice, Math.max(customer.offer + ONE, Math.round(customer.offer + (customer.highestPrice - customer.offer) * raise)));
    const verdict = isCloseAsk(config, customer, askGold) ? "Close!" : "Way too steep!";
    customer.reply = `"${verdict} I'll do ${customer.offer}g."`;
    playShopSound(world, config.sounds.haggle);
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

export function bestDaysIn(book: ShopRecordBook, difficulty: Difficulty): number {
    return recordTableOf(book, difficulty.name)[FIRST_RANK]?.days ?? NO_RECORD;
}

function rankWin(world: World, difficulty: Difficulty): void {
    const config = world.resources.get(ShopConfig), state = world.resources.get(ShopState), book = loadShopRecords(world);
    state.recordRank = addShopRecord(book, difficulty.name, {days: state.day, goldLeft: state.gold}, config.recordsPerDifficulty);
    if (state.recordRank !== NOT_RANKED) saveShopRecords(world, book);
    state.bestDays = bestDaysIn(book, difficulty);
}

function buyDeed(world: World): void {
    const config = world.resources.get(ShopConfig), state = world.resources.get(ShopState), difficulty = difficultyOf(world);
    state.gold -= difficulty.deedGold;
    state.phase = ShopPhase.Won;
    rankWin(world, difficulty);
    record(world, `Bought the deed for ${difficulty.deedGold}g.`);
    playShopSound(world, config.sounds.deed);
    forgetSavedShop(world);
}

export function closeDay(world: World): void {
    const config = world.resources.get(ShopConfig), state = world.resources.get(ShopState), difficulty = difficultyOf(world);
    const rent = rentDueOn(difficulty, state.day);
    if (state.gold < rent) {
        state.phase = ShopPhase.Bankrupt;
        state.message = `Rent was ${rent}g and you had ${state.gold}g. The shop closes.`;
        playShopSound(world, config.sounds.bankrupt);
        forgetSavedShop(world);
        return;
    }
    state.gold -= rent;
    state.rentPaid = rent;
    record(world, `Paid ${rent}g rent.`);
    if (state.gold >= difficulty.deedGold) {
        buyDeed(world);
        return;
    }
    state.phase = ShopPhase.DayOver;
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
    state.message = `Day ${state.day}: rent tonight is ${rentDueOn(difficultyOf(world), state.day)}g.`;
    saveShop(world);
}

export function reloadShopState(world: World): void {
    const path = dataAssetPathOf(world.resources.get(ShopState));
    if (path === undefined || world.resources.get(DataAssets).reload(path) === undefined) {
        throw new Error(`ShopState has no starting values to reload: load it from ${STATE_FILE} through "resources" in jsengine.project.json`);
    }
}

function restoreBestDays(world: World): void {
    const state = world.resources.get(ShopState);
    state.bestDays = bestDaysIn(loadShopRecords(world), difficultyOf(world));
    state.recordRank = NOT_RANKED;
}

export function startNewShop(world: World, difficulty: number): void {
    reloadShopState(world);
    const state = world.resources.get(ShopState);
    state.gold = difficultyAt(world.resources.get(ShopConfig), difficulty).startingGold;
    state.difficulty = difficulty;
    restoreBestDays(world);
    state.phase = ShopPhase.Waiting;
    saveShop(world);
}

export function continueSavedShop(world: World): void {
    reloadShopState(world);
    restoreSavedShop(world);
    restoreBestDays(world);
}

export function daysText(count: number): string {
    return count === ONE ? `${count} day` : `${count} days`;
}

function bestDaysPart(state: ShopState): string {
    return state.bestDays === NO_RECORD ? "" : `   Best: ${daysText(state.bestDays)}`;
}

function rankLine(state: ShopState, difficulty: Difficulty, tableSize: number): string {
    if (state.recordRank === NOT_RANKED) return `Not in the ${difficulty.name} top ${tableSize}${bestDaysPart(state)}`;
    const rank = `Rank #${state.recordRank + RANK_NUMBER_OFFSET} on ${difficulty.name}`;
    return state.recordRank === FIRST_RANK ? `${rank}   New best!` : `${rank}${bestDaysPart(state)}`;
}

export function daySummaryOf(world: World): DaySummary {
    const config = world.resources.get(ShopConfig), state = world.resources.get(ShopState), difficulty = difficultyOf(world);
    const takings = `Sales: ${state.salesToday}   Earned: ${state.earnedToday}g   Restocking: ${state.spentToday}g`;
    if (state.phase === ShopPhase.Bankrupt) {
        return {
            title: `Day ${state.day}: bankrupt (${difficulty.name})`,
            text: `${takings}\nRent due: ${rentDueOn(difficulty, state.day)}g   Gold: ${state.gold}g`,
            buttonLabel: " Start a new shop ",
            startsOver: true,
        };
    }
    if (state.phase === ShopPhase.Won) {
        return {
            title: `Day ${state.day}: the shop is yours! (${difficulty.name})`,
            text: `You bought the deed (${difficulty.deedGold}g) in ${daysText(state.day)}.\nGold left: ${state.gold}g   ${rankLine(state, difficulty, config.recordsPerDifficulty)}\n\n${takings}\nRent paid: ${state.rentPaid}g   Profit: ${signedGold(profitToday(state))}g`,
            buttonLabel: " Start a new shop ",
            startsOver: true,
        };
    }
    return {
        title: `Day ${state.day} is over (${difficulty.name})`,
        text: `${takings}\nRent paid: ${state.rentPaid}g   Profit: ${signedGold(profitToday(state))}g   Gold left: ${state.gold}g\nDeed: ${state.gold}/${difficulty.deedGold}g, ${difficulty.deedGold - state.gold}g to go`,
        buttonLabel: " Open the next day ",
        startsOver: false,
    };
}
