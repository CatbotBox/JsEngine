import type {World} from "@jsengine/engine/core";
import {Random} from "@jsengine/engine/math";
import {DataAssets, dataAssetPathOf} from "@jsengine/engine/scene";
import {beginCoachingFirstShop} from "./coaching";
import {CustomerMood} from "./components";
import type {Customer} from "./components";
import {CONFIG_FILE} from "./configFile";
import {difficultyAt, difficultyOf} from "./runOptions";
import {isGreatSale, showGreatSalePopup, showSalePopup} from "./salePopup";
import {customersPerDayOf, eventOf, highestPriceFactorOf, isRushOrder, kindWeightOf, NO_ITEM, restockCostOf, rollDay, usualRestockCostOf} from "./shopEvents";
import {earnDeedGoals, earnRentGoals, earnSaleGoals, earnUpgradeGoals, saveShopGoals} from "./shopGoals";
import {addShopRecord, FIRST_RANK, NOT_RANKED, recordTableOf} from "./shopRecords";
import type {ShopRecordBook} from "./shopRecords";
import {forgetSavedShop, forgetShopRecords, loadShopRecords, restoreSavedShop, saveShop, saveShopRecords} from "./shopSave";
import {playShopSound} from "./shopSounds";
import {availableUpgradesOf, isItemUnlocked, meetsRequirement, shelfCapacityOf, upgradeTotalsOf} from "./shopUpgrades";
import {ShopConfig, ShopPhase, ShopState} from "../generated/config";
import type {CustomerKind, CustomerNotes, DayNotes, Difficulty, RunTotals} from "../generated/config";

const STATE_FILE = "assets/state.asset.json";
const FIRST_DAY = 1;
const NONE = 0;
const ONE = 1;
const LOWEST_OFFER_GOLD = 1;
const LAST_OFFSET = 1;
const AT_COUNTER = true;
const ON_THE_WAY = false;

export const NO_RECORD = 0;

export const AskOutcome = {
    Sold: "sold",
    Raised: "raised",
    WalkedOut: "walkedOut",
} as const;

export type AskOutcome = typeof AskOutcome[keyof typeof AskOutcome];

export const UpgradeOutcome = {
    Bought: "bought",
    NotEnoughGold: "notEnoughGold",
    Unavailable: "unavailable",
} as const;

export type UpgradeOutcome = typeof UpgradeOutcome[keyof typeof UpgradeOutcome];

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
    const {firstDayGold, risePerDayGold, lateFromDay, lateRisePerDayGold} = difficulty.rent, lateDays = Math.max(NONE, day - lateFromDay + ONE);
    return firstDayGold + risePerDayGold * (day - FIRST_DAY) + lateRisePerDayGold * lateDays;
}

export function signedGold(gold: number): string {
    return gold < NONE ? `${gold}` : `+${gold}`;
}

export function profitToday(state: ShopState): number {
    return state.earnedToday - state.spentToday - state.rentPaid;
}

function addToLedger(world: World, line: string): void {
    const state = world.resources.get(ShopState), ledgerLength = world.resources.get(ShopConfig).ledgerLength;
    state.ledger = [...state.ledger, line].slice(-ledgerLength);
}

export function record(world: World, line: string): void {
    world.resources.get(ShopState).message = line;
    addToLedger(world, line);
}

export function wantedItemsOf(config: ShopConfig, kind: CustomerKind): number[] {
    if (kind.wants.length === NONE) throw new Error(`${CONFIG_FILE}: customer kind "${kind.name}" wants no items`);
    return kind.wants.map(name => {
        const item = config.items.findIndex(shopItem => shopItem.name === name);
        if (item === NO_ITEM) throw new Error(`${CONFIG_FILE}: customer kind "${kind.name}" wants "${name}", which is not in items`);
        return item;
    });
}

function unlockedWantsOf(config: ShopConfig, state: ShopState, kind: CustomerKind): number[] {
    return wantedItemsOf(config, kind).filter(item => isItemUnlocked(config, state, item));
}

function visitingKindsOf(config: ShopConfig, state: ShopState): number[] {
    const visiting: number[] = [];
    config.customerKinds.forEach((kind, index) => {
        if (meetsRequirement(state, kind.requires) && unlockedWantsOf(config, state, kind).length !== NONE) visiting.push(index);
    });
    return visiting;
}

export function requireValidCustomerKinds(config: ShopConfig): void {
    if (config.customerKinds.length === NONE) throw new Error(`${CONFIG_FILE}: customerKinds is empty`);
    if (!config.customerKinds.some(kind => kind.weight > NONE)) throw new Error(`${CONFIG_FILE}: no customer kind has a weight above 0`);
    for (const kind of config.customerKinds) wantedItemsOf(config, kind);
    const opensWithVisitors = config.customerKinds.some(kind => kind.weight > NONE && kind.requires === undefined
        && wantedItemsOf(config, kind).some(item => config.items[item].requires === undefined));
    if (!opensWithVisitors) throw new Error(`${CONFIG_FILE}: no customer kind visits a new shop: give one kind a weight above 0, no requires and an item that needs no upgrade`);
}

function pickedKindOf(config: ShopConfig, state: ShopState, random: Random): number {
    const kinds = visitingKindsOf(config, state);
    if (kinds.length === NONE) throw new Error(`${CONFIG_FILE}: no customer kind can visit the shop with its upgrades (${state.upgrades.join(", ")})`);
    const weights = kinds.map(kind => kindWeightOf(config, state, kind));
    let remainingWeight = random.next() * weights.reduce((total, weight) => total + weight, NONE);
    for (let index = 0; index < kinds.length; index++) {
        remainingWeight -= weights[index];
        if (remainingWeight < NONE) return kinds[index];
    }
    return kinds[kinds.length - LAST_OFFSET];
}

export function rollCustomer(config: ShopConfig, state: ShopState, random: Random, customer: Customer): CustomerKind {
    customer.kind = pickedKindOf(config, state, random);
    const kind = config.customerKinds[customer.kind];
    const wanted = unlockedWantsOf(config, state, kind);
    customer.item = wanted[random.indexBelow(wanted.length)];
    const price = config.items[customer.item].price, priceFactor = highestPriceFactorOf(config, state, customer.item);
    customer.highestPrice = Math.max(LOWEST_OFFER_GOLD, Math.round(price * priceFactor * random.between(kind.limitFraction.lowest, kind.limitFraction.highest)));
    customer.offer = Math.min(customer.highestPrice, Math.max(LOWEST_OFFER_GOLD, Math.round(customer.highestPrice * random.between(kind.openingFraction.lowest, kind.openingFraction.highest))));
    customer.patience = kind.patience.fewest + random.indexBelow(kind.patience.most - kind.patience.fewest + ONE) + upgradeTotalsOf(config, state).patience;
    customer.startingPatience = customer.patience;
    customer.mood = CustomerMood.None;
    customer.moodMs = NONE;
    customer.reply = "";
    customer.leaving = false;
    return kind;
}

function saveCustomer(world: World, {kind, item, offer, highestPrice, patience, startingPatience, reply}: Readonly<Customer>, atCounter: boolean): void {
    world.resources.get(ShopState).customer = {kind, item, offer, highestPrice, patience, startingPatience, reply, atCounter};
    saveShop(world);
}

function saveAnsweredCustomer(world: World): void {
    const state = world.resources.get(ShopState);
    state.customer = undefined;
    state.customerAnswered = true;
    saveShop(world);
}

function bringBackCustomer(config: ShopConfig, {kind, item, offer, highestPrice, patience, startingPatience, reply}: CustomerNotes, customer: Customer): void {
    customer.kind = kind;
    customer.item = item;
    customer.offer = offer;
    customer.highestPrice = highestPrice;
    customer.patience = patience;
    customer.startingPatience = startingPatience;
    customer.reply = reply;
    customer.mood = CustomerMood.None;
    customer.moodMs = config.reactions.showMs + config.reactions.popMs;
    customer.leaving = false;
}

export function receiveCustomer(world: World, customer: Customer): CustomerKind {
    const config = world.resources.get(ShopConfig), state = world.resources.get(ShopState), returning = state.customer;
    if (returning === undefined) rollCustomer(config, state, world.resources.getOrCreate(Random), customer);
    else bringBackCustomer(config, returning, customer);
    if (returning?.atCounter === true) welcomeCustomer(world, customer);
    else {
        state.phase = ShopPhase.Arriving;
        saveCustomer(world, customer, ON_THE_WAY);
    }
    return config.customerKinds[customer.kind];
}

export function welcomeCustomer(world: World, customer: Customer): void {
    const state = world.resources.get(ShopState);
    state.phase = ShopPhase.Haggling;
    state.counterItem = customer.item;
    saveCustomer(world, customer, AT_COUNTER);
}

function withStockChanged(stock: readonly number[], item: number, change: number): number[] {
    return stock.map((count, index) => index === item ? count + change : count);
}

function react(customer: Customer, mood: CustomerMood): void {
    customer.mood = mood;
    customer.moodMs = NONE;
}

function noteBestSale(best: DayNotes | RunTotals, item: string, priceGold: number): void {
    if (priceGold <= best.bestGold) return;
    best.bestItem = item;
    best.bestGold = priceGold;
}

export function sellItem(world: World, customer: Customer, priceGold: number): void {
    const config = world.resources.get(ShopConfig), state = world.resources.get(ShopState), item = customer.item;
    const margin = priceGold - (config.items[item]?.cost ?? NONE);
    state.counterItem = NO_ITEM;
    state.stock = withStockChanged(state.stock, item, -ONE);
    state.gold += priceGold;
    state.salesToday++;
    state.earnedToday += priceGold;
    state.run.itemsSold++;
    noteBestSale(state.today, itemName(world, item), priceGold);
    noteBestSale(state.run, itemName(world, item), priceGold);
    record(world, `Sold ${itemName(world, item)}: ${priceGold}g (${signedGold(margin)}).`);
    react(customer, CustomerMood.Happy);
    const great = isGreatSale(config, item, priceGold);
    playShopSound(world, great ? config.sounds.greatSale : config.sounds.sale);
    if (great) showGreatSalePopup(world, priceGold);
    else showSalePopup(world, priceGold);
    earnSaleGoals(world, customer, priceGold);
    saveAnsweredCustomer(world);
}

export function isCloseAsk(config: ShopConfig, customer: Customer, askGold: number): boolean {
    return askGold - customer.highestPrice <= Math.ceil(customer.highestPrice * config.haggle.closeFraction);
}

export function openingAskOf(config: ShopConfig, customer: Customer): number {
    return Math.max(config.items[customer.item]?.price ?? NONE, customer.offer + config.haggle.askStepGold);
}

export function askCustomer(world: World, customer: Customer, askGold: number): AskOutcome {
    const state = world.resources.get(ShopState), today = state.today;
    today.asks++;
    if (askGold <= customer.highestPrice) {
        sellItem(world, customer, Math.max(askGold, customer.offer));
        return AskOutcome.Sold;
    }
    const config = world.resources.get(ShopConfig);
    customer.patience--;
    if (customer.patience <= NONE) {
        record(world, `Asked ${askGold}g for ${itemName(world, customer.item)}; the customer stormed out.`);
        today.stormedOut++;
        state.counterItem = NO_ITEM;
        react(customer, CustomerMood.Stormed);
        playShopSound(world, config.sounds.stormOut);
        saveAnsweredCustomer(world);
        return AskOutcome.WalkedOut;
    }
    const raise = config.haggle.offerRaiseFraction;
    customer.offer = Math.min(customer.highestPrice, Math.max(customer.offer + ONE, Math.round(customer.offer + (customer.highestPrice - customer.offer) * raise)));
    const close = isCloseAsk(config, customer, askGold);
    react(customer, close ? CustomerMood.Close : CustomerMood.Steep);
    customer.reply = `"${close ? "Close!" : "Way too steep!"} I'll do ${customer.offer}g."`;
    playShopSound(world, config.sounds.haggle);
    saveCustomer(world, customer, AT_COUNTER);
    return AskOutcome.Raised;
}

export function refuseCustomer(world: World, customer: Customer): void {
    const state = world.resources.get(ShopState), name = itemName(world, customer.item);
    if (stockOf(state, customer.item) > NONE) {
        state.today.sentAway++;
        record(world, `Turned down ${customer.offer}g for ${name}.`);
    } else {
        state.today.missed = state.stock.map((_, item) => (state.today.missed[item] ?? NONE) + (item === customer.item ? ONE : NONE));
        record(world, `Missed a sale: no ${name} on the shelf.`);
    }
    state.counterItem = NO_ITEM;
    react(customer, CustomerMood.Sad);
    playShopSound(world, world.resources.get(ShopConfig).sounds.walkOut);
    saveAnsweredCustomer(world);
}

export function buyStock(world: World, item: number): void {
    const config = world.resources.get(ShopConfig), state = world.resources.get(ShopState);
    const shopItem = config.items[item];
    if (shopItem === undefined) return;
    if (!isItemUnlocked(config, state, item)) {
        state.message = `${shopItem.name} needs the ${shopItem.requires} upgrade.`;
        return;
    }
    const capacity = shelfCapacityOf(config, state), cost = restockCostOf(config, state, item), rushed = isRushOrder(config, state, item);
    if (stockOf(state, item) >= capacity) {
        state.message = `The ${shopItem.name} shelf is full (${capacity}).`;
        return;
    }
    if (state.gold < cost) {
        state.message = rushed ? `Not enough gold to rush in ${shopItem.name} (${cost}g).` : `Not enough gold for ${shopItem.name} (${cost}g).`;
        return;
    }
    state.gold -= cost;
    state.spentToday += cost;
    if (rushed) state.today.rushGold += cost - usualRestockCostOf(config, state, item);
    state.stock = withStockChanged(state.stock, item, ONE);
    record(world, rushed ? `Rushed in ${shopItem.name} for ${cost}g.` : `Bought ${shopItem.name} for ${cost}g.`);
    playShopSound(world, config.sounds.restock);
    saveShop(world);
}

export function buyUpgrade(world: World, upgrade: number): UpgradeOutcome {
    const config = world.resources.get(ShopConfig), state = world.resources.get(ShopState);
    const chosen = config.upgrades[upgrade];
    if (chosen === undefined || state.phase !== ShopPhase.DayOver || !availableUpgradesOf(config, state).includes(upgrade)) return UpgradeOutcome.Unavailable;
    if (state.gold < chosen.cost) {
        state.upgradeNotice = `Not enough gold for ${chosen.name} (${chosen.cost}g).`;
        return UpgradeOutcome.NotEnoughGold;
    }
    state.gold -= chosen.cost;
    state.upgrades = [...state.upgrades, chosen.name];
    state.upgradeNotice = `Bought ${chosen.name} for ${chosen.cost}g.`;
    addToLedger(world, state.upgradeNotice);
    earnUpgradeGoals(world);
    playShopSound(world, config.sounds.restock);
    saveShop(world);
    return UpgradeOutcome.Bought;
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
    earnDeedGoals(world);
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
    earnRentGoals(world);
    if (state.gold >= difficulty.deedGold) {
        buyDeed(world);
        return;
    }
    state.phase = ShopPhase.DayOver;
    playShopSound(world, config.sounds.dayOver);
    saveShop(world);
}

export function finishVisit(world: World): void {
    const state = world.resources.get(ShopState);
    state.customer = undefined;
    state.customerAnswered = false;
    state.customersServed++;
    if (state.customersServed >= customersPerDayOf(world.resources.get(ShopConfig), state)) {
        closeDay(world);
        return;
    }
    state.phase = ShopPhase.Waiting;
    saveShop(world);
}

function freshDayNotes(): DayNotes {
    return {asks: NONE, stormedOut: NONE, sentAway: NONE, missed: [], rushGold: NONE, bestItem: "", bestGold: NONE};
}

export function openNextDay(world: World): void {
    const config = world.resources.get(ShopConfig), state = world.resources.get(ShopState);
    if (state.phase !== ShopPhase.DayOver) return;
    state.day++;
    state.customersServed = NONE;
    state.salesToday = NONE;
    state.earnedToday = NONE;
    state.spentToday = NONE;
    state.rentPaid = NONE;
    state.today = freshDayNotes();
    state.ledger = [];
    state.upgradeNotice = "";
    rollDay(config, state, world.resources.getOrCreate(Random));
    state.phase = ShopPhase.Waiting;
    const rent = rentDueOn(difficultyOf(world), state.day), event = eventOf(config, state);
    state.message = event === undefined ? `Day ${state.day}: rent tonight is ${rent}g.` : `Day ${state.day}: ${event.name}. Rent tonight is ${rent}g.`;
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

export function resetShopRecords(world: World): void {
    saveShopGoals(world);
    forgetShopRecords(world);
    restoreBestDays(world);
}

export function startNewShop(world: World, difficulty: number): void {
    reloadShopState(world);
    beginCoachingFirstShop(world);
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
    if (world.resources.get(ShopState).customerAnswered) finishVisit(world);
}

export function daysText(count: number): string {
    return count === ONE ? `${count} day` : `${count} days`;
}
