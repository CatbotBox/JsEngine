import type {World} from "@jsengine/engine/core";
import {Random} from "@jsengine/engine/math";
import {DataAssets, dataAssetPathOf} from "@jsengine/engine/scene";
import {beginCoachingFirstShop} from "./coaching";
import {CustomerMood} from "./components";
import type {Customer} from "./components";
import {goodsCountOf, stockChangedBy, stockOf} from "./goods";
import {freshRegularNotes} from "./regulars";
import {difficultyAt, difficultyOf} from "./runOptions";
import {customersPerDayOf, eventOf, isRushOrder, restockCostOf, rolledNewsFor, startRolledDay, usualRestockCostOf} from "./shopEvents";
import {earnDeedGoals, earnRentGoals, earnUpgradeGoals, saveShopGoals} from "./shopGoals";
import {addShopRecord, FIRST_RANK, NOT_RANKED, recordTableOf} from "./shopRecords";
import type {ShopRecordBook} from "./shopRecords";
import {forgetSavedShop, forgetShopRecords, loadShopRecords, restoreSavedShop, saveShop, saveShopRecords} from "./shopSave";
import {playShopSound} from "./shopSounds";
import {availableUpgradesOf, isItemUnlocked, shelfCapacityOf} from "./shopUpgrades";
import {sellsGoods} from "./visitForms";
import {rollVisit} from "./visitRolling";
import {CustomerNotes, ShopConfig, ShopPeople, ShopPhase, ShopState} from "../generated/config";
import type {DayNotes, Difficulty, Visit} from "../generated/config";

const STATE_FILE = "assets/state.asset.json";
const FIRST_DAY = 1;
const NONE = 0;
const ONE = 1;
const AT_COUNTER = true;
const ON_THE_WAY = false;

export const NO_RECORD = 0;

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

export function record(world: World, line: string, ledgerLine = line): void {
    world.resources.get(ShopState).message = line;
    addToLedger(world, ledgerLine);
}

function saveVisit(world: World, visit: Visit, atCounter: boolean): void {
    world.resources.get(ShopState).customer = Object.assign(new CustomerNotes(), {visit, atCounter});
    saveShop(world);
}

export function receiveCustomer(world: World, customer: Customer): Visit {
    const state = world.resources.get(ShopState), returning = state.customer;
    const visit = returning?.visit ?? rollVisit(world.resources.get(ShopConfig), world.resources.get(ShopPeople), state, world.resources.getOrCreate(Random));
    customer.mood = CustomerMood.None;
    customer.moodMs = NONE;
    customer.leaving = false;
    if (returning?.atCounter === true) welcomeCustomer(world);
    else {
        state.phase = ShopPhase.Arriving;
        saveVisit(world, visit, ON_THE_WAY);
    }
    return visit;
}

export function welcomeCustomer(world: World): void {
    const state = world.resources.get(ShopState), visit = state.customer?.visit;
    if (visit === undefined) throw new Error("There is no customer in the shop to welcome");
    state.phase = ShopPhase.Haggling;
    state.counterGoods = sellsGoods(visit) ? visit.goods : [];
    saveVisit(world, visit, AT_COUNTER);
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
    state.stock = stockChangedBy(state.stock, [goodsCountOf(item)], ONE);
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
    return {asks: NONE, stormedOut: NONE, sentAway: NONE, missed: [], rushGold: NONE, deals: NONE, bestItem: "", bestGold: NONE};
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
    state.newsHeard = "";
    startRolledDay(config, state, world.resources.getOrCreate(Random));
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
    state.regulars = freshRegularNotes(world.resources.get(ShopPeople));
    state.tomorrow = rolledNewsFor(world.resources.get(ShopConfig), state, state.day + ONE, world.resources.getOrCreate(Random));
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
