import type {World} from "@jsengine/engine/core";
import {Random} from "@jsengine/engine/math";
import {NOT_RANKED} from "@jsengine/engine/saveData";
import {DataAssets, dataAssetPathOf} from "@jsengine/engine/scene";
import {CustomerMood} from "./components";
import type {Customer} from "./components";
import {goodsCountOf, stockChangedBy, stockOf} from "./goods";
import {freshRegularNotes} from "./regulars";
import {difficultyAt, difficultyOf} from "./runOptions";
import {deliveryCostOf, marketCostOf, restockCostOf, rolledMarketOf} from "./market";
import {forgetRumour, rumourVerdictOf, spreadRumour} from "./rumours";
import {customersLostToGossip, customersPerDayOf, eventOf, rolledNewsFor, startRolledDay} from "./shopEvents";
import {earnDeedGoals, earnRentGoals, earnUpgradeGoals} from "./shopGoals";
import {addShopRecord, FIRST_RANK, recordTableOf} from "./shopRecords";
import type {ShopRecordBook} from "./shopRecords";
import {forgetSavedShop, forgetShopRecords, loadShopRecords, restoreSavedShop, saveShop, saveShopRecords} from "./shopSave";
import {playShopSound} from "./shopSounds";
import {isInspection, planSpecialDay, specialToday, startSpecialDay} from "./specialDays";
import {availableUpgradesOf, isItemUnlocked, shelfCapacityOf} from "./shopUpgrades";
import {clearLot, isFairEve, rollFair, sendLotOff} from "./townFair";
import {wantsGoods} from "./visitForms";
import {rollVisit} from "./visitRolling";
import {CustomerNotes, ShopConfig, ShopPeople, ShopPhase, ShopState} from "../generated/resources";
import type {DayNotes, Difficulty, Visit} from "../generated/resources";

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
    state.counterGoods = wantsGoods(visit) ? visit.goods : [];
    saveVisit(world, visit, AT_COUNTER);
}

function tell(state: ShopState, line: string): void {
    state.message = line;
    if (state.phase === ShopPhase.Morning) state.notice = line;
}

export function buyStock(world: World, item: number): void {
    const config = world.resources.get(ShopConfig), state = world.resources.get(ShopState);
    const shopItem = config.items[item];
    if (shopItem === undefined) return;
    if (!isItemUnlocked(config, state, item)) {
        tell(state, `${shopItem.name} needs the ${shopItem.requires} upgrade.`);
        return;
    }
    const capacity = shelfCapacityOf(config, state), cost = restockCostOf(config, state, item), delivered = state.phase !== ShopPhase.Morning;
    if (state.customer !== undefined && isInspection(world.resources.get(ShopPeople), state.customer.visit)) {
        tell(state, "No deliveries while the inspector looks around.");
        return;
    }
    if (stockOf(state, item) >= capacity) {
        tell(state, `The ${shopItem.name} shelf is full (${capacity}).`);
        return;
    }
    if (state.gold < cost) {
        tell(state, `Not enough gold for ${shopItem.name} (${cost}g).`);
        return;
    }
    state.gold -= cost;
    state.spentToday += cost;
    if (delivered) state.today.deliveryGold += deliveryCostOf(config, state, item) - marketCostOf(config, state, item);
    state.stock = stockChangedBy(state.stock, [goodsCountOf(item)], ONE);
    const line = `${delivered ? "Delivered" : "Bought"}: ${shopItem.name} for ${cost}g.`;
    tell(state, line);
    addToLedger(world, line);
    playShopSound(world, config.sounds.restock);
    saveShop(world);
}

export function buyUpgrade(world: World, upgrade: number): UpgradeOutcome {
    const config = world.resources.get(ShopConfig), state = world.resources.get(ShopState);
    const chosen = config.upgrades[upgrade];
    if (chosen === undefined || state.phase !== ShopPhase.DayOver || !availableUpgradesOf(config, state).includes(upgrade)) return UpgradeOutcome.Unavailable;
    if (state.gold < chosen.cost) {
        state.notice = `Not enough gold for ${chosen.name} (${chosen.cost}g).`;
        return UpgradeOutcome.NotEnoughGold;
    }
    state.gold -= chosen.cost;
    state.upgrades = [...state.upgrades, chosen.name];
    state.notice = `Bought ${chosen.name} for ${chosen.cost}g.`;
    addToLedger(world, state.notice);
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
    const people = world.resources.get(ShopPeople), random = world.resources.getOrCreate(Random);
    spreadRumour(config, people, state, random);
    if (isFairEve(people, state.day)) rollFair(people, state, random);
    state.phase = ShopPhase.DayOver;
    playShopSound(world, config.sounds.dayOver);
    saveShop(world);
}

function endDay(world: World): void {
    const state = world.resources.get(ShopState);
    if (state.fair.lot === undefined) {
        closeDay(world);
        return;
    }
    state.phase = ShopPhase.Auction;
    saveShop(world);
}

export function finishVisit(world: World): void {
    const state = world.resources.get(ShopState);
    state.customer = undefined;
    state.customerAnswered = false;
    state.customersServed++;
    if (state.customersServed >= customersPerDayOf(world.resources.get(ShopConfig), world.resources.get(ShopPeople), state)) {
        endDay(world);
        return;
    }
    state.phase = ShopPhase.Waiting;
    saveShop(world);
}

function freshDayNotes(): DayNotes {
    return {asks: NONE, stormedOut: NONE, sentAway: NONE, missed: [], deliveryGold: NONE, deals: NONE, bestItem: "", bestGold: NONE};
}

export function openNextDay(world: World): void {
    const config = world.resources.get(ShopConfig), people = world.resources.get(ShopPeople), state = world.resources.get(ShopState), random = world.resources.getOrCreate(Random);
    if (state.phase !== ShopPhase.DayOver) return;
    state.day++;
    state.customersServed = NONE;
    state.salesToday = NONE;
    state.earnedToday = NONE;
    state.spentToday = NONE;
    state.rentPaid = NONE;
    state.gossipCustomers = customersLostToGossip(config, state);
    state.today = freshDayNotes();
    state.ledger = [];
    state.notice = "";
    clearLot(state);
    startSpecialDay(people, state, random);
    startRolledDay(config, people, state, random);
    state.marketGold = rolledMarketOf(config, random);
    state.phase = ShopPhase.Morning;
    if (state.day < config.market.fromDay) {
        openShop(world);
        return;
    }
    playShopSound(world, config.sounds.marketOpens);
    saveShop(world);
}

export function openShop(world: World): void {
    const config = world.resources.get(ShopConfig), people = world.resources.get(ShopPeople), state = world.resources.get(ShopState);
    if (state.phase !== ShopPhase.Morning) return;
    sendLotOff(config, people, state, world.resources.getOrCreate(Random));
    const news = specialToday(people, state)?.title ?? eventOf(config, state)?.name, verdict = rumourVerdictOf(config, state);
    const lines = [news === undefined ? "" : `${news}.`, verdict, `Rent tonight is ${rentDueOn(difficultyOf(world), state.day)}g.`];
    state.message = `Day ${state.day}: ${lines.filter(line => line !== "").join(" ")}`;
    state.notice = "";
    state.phase = ShopPhase.Waiting;
    if (verdict !== "") playShopSound(world, verdict === config.rumours.cameTrue ? config.sounds.rumourTrue : config.sounds.rumourWrong);
    forgetRumour(state);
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
    forgetShopRecords(world);
    restoreBestDays(world);
}

export function startNewShop(world: World, difficulty: number): void {
    reloadShopState(world);
    const config = world.resources.get(ShopConfig), people = world.resources.get(ShopPeople), state = world.resources.get(ShopState), random = world.resources.getOrCreate(Random);
    state.gold = difficultyAt(config, difficulty).startingGold;
    state.difficulty = difficulty;
    state.regulars = freshRegularNotes(people);
    planSpecialDay(people, state, people.specials.firstDay, random);
    state.tomorrow = rolledNewsFor(config, people, state, state.day + ONE, random);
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
