import type {World} from "@jsengine/engine/core";
import {SaveData} from "@jsengine/engine/saveData";
import type {SaveDocument} from "@jsengine/engine/saveData";
import {ShopConfig, ShopPhase, ShopState} from "../generated/config";

export interface SavedShop {
    readonly day: number;
    readonly gold: number;
    readonly stock: readonly number[];
    readonly customersServed: number;
    readonly salesToday: number;
    readonly earnedToday: number;
    readonly spentToday: number;
    readonly rentPaid: number;
    readonly ledger: readonly string[];
}

const DAY_AND_STOCK_VERSION = 1;
const WHOLE_DAY_VERSION = 2;
const NOTHING_YET = 0;
const NO_LEDGER: readonly string[] = [];

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isCount(value: unknown): value is number {
    return typeof value === "number" && Number.isInteger(value) && value >= NOTHING_YET;
}

function isLedger(value: unknown): value is string[] {
    return Array.isArray(value) && value.every(line => typeof line === "string");
}

function savedShopOf(data: unknown, storedVersion: number): SavedShop | undefined {
    if (!isRecord(data)) return undefined;
    const {day, gold, stock} = data;
    if (!isCount(day) || !isCount(gold) || !Array.isArray(stock) || !stock.every(isCount)) return undefined;
    if (storedVersion === DAY_AND_STOCK_VERSION) {
        return {day, gold, stock, customersServed: NOTHING_YET, salesToday: NOTHING_YET, earnedToday: NOTHING_YET, spentToday: NOTHING_YET, rentPaid: NOTHING_YET, ledger: NO_LEDGER};
    }
    if (storedVersion !== WHOLE_DAY_VERSION) return undefined;
    const {customersServed, salesToday, earnedToday, spentToday, rentPaid, ledger} = data;
    if (!isCount(customersServed) || !isCount(salesToday) || !isCount(earnedToday) || !isCount(spentToday) || !isCount(rentPaid) || !isLedger(ledger)) return undefined;
    return {day, gold, stock, customersServed, salesToday, earnedToday, spentToday, rentPaid, ledger};
}

export const SHOP_DOCUMENT: SaveDocument<SavedShop | undefined> = {
    key: "shop",
    version: WHOLE_DAY_VERSION,
    fallback: () => undefined,
    read: savedShopOf,
};

export function hasSavedShop(world: World): boolean {
    return world.resources.getOrCreate(SaveData).load(SHOP_DOCUMENT) !== undefined;
}

export function restoreSavedShop(world: World): void {
    const saved = world.resources.getOrCreate(SaveData).load(SHOP_DOCUMENT);
    if (saved === undefined) return;
    const state = world.resources.get(ShopState);
    state.day = saved.day;
    state.gold = saved.gold;
    state.stock = state.stock.map((count, item) => saved.stock[item] ?? count);
    state.customersServed = saved.customersServed;
    state.salesToday = saved.salesToday;
    state.earnedToday = saved.earnedToday;
    state.spentToday = saved.spentToday;
    state.rentPaid = saved.rentPaid;
    state.ledger = [...saved.ledger];
    const dayOver = saved.customersServed >= world.resources.get(ShopConfig).customersPerDay;
    state.phase = dayOver ? ShopPhase.DayOver : ShopPhase.Waiting;
    state.message = dayOver ? `Welcome back. Day ${saved.day} is over.` : `Welcome back to day ${saved.day}.`;
}

export function saveShop(world: World): void {
    const state = world.resources.get(ShopState);
    world.resources.getOrCreate(SaveData).save(SHOP_DOCUMENT, {
        day: state.day,
        gold: state.gold,
        stock: [...state.stock],
        customersServed: state.customersServed,
        salesToday: state.salesToday,
        earnedToday: state.earnedToday,
        spentToday: state.spentToday,
        rentPaid: state.rentPaid,
        ledger: [...state.ledger],
    });
}

export function forgetSavedShop(world: World): void {
    world.resources.getOrCreate(SaveData).remove(SHOP_DOCUMENT);
}

export interface ShopRecord {
    readonly fewestDaysToDeed: number;
}

const FIRST_RECORD_VERSION = 1;
const NO_RECORD: ShopRecord = {fewestDaysToDeed: NOTHING_YET};

function shopRecordOf(data: unknown, storedVersion: number): ShopRecord | undefined {
    if (storedVersion !== FIRST_RECORD_VERSION || !isRecord(data) || !isCount(data.fewestDaysToDeed)) return undefined;
    return {fewestDaysToDeed: data.fewestDaysToDeed};
}

export const SHOP_RECORD_DOCUMENT: SaveDocument<ShopRecord> = {
    key: "shopRecord",
    version: FIRST_RECORD_VERSION,
    fallback: () => NO_RECORD,
    read: shopRecordOf,
};

export function restoreShopRecord(world: World): void {
    const state = world.resources.get(ShopState);
    state.bestDays = world.resources.getOrCreate(SaveData).load(SHOP_RECORD_DOCUMENT).fewestDaysToDeed;
    state.newBest = false;
}

export function saveShopRecord(world: World): void {
    world.resources.getOrCreate(SaveData).save(SHOP_RECORD_DOCUMENT, {fewestDaysToDeed: world.resources.get(ShopState).bestDays});
}

export interface SavedVolumes {
    readonly musicVolume: number;
    readonly soundVolume: number;
}

const FIRST_VOLUMES_VERSION = 1;
const SILENT = 0;
const FULL_VOLUME = 1;

function isVolume(value: unknown): value is number {
    return typeof value === "number" && value >= SILENT && value <= FULL_VOLUME;
}

function savedVolumesOf(data: unknown, storedVersion: number): SavedVolumes | undefined {
    if (storedVersion !== FIRST_VOLUMES_VERSION || !isRecord(data) || !isVolume(data.musicVolume) || !isVolume(data.soundVolume)) return undefined;
    return {musicVolume: data.musicVolume, soundVolume: data.soundVolume};
}

export const VOLUMES_DOCUMENT: SaveDocument<SavedVolumes | undefined> = {
    key: "volumes",
    version: FIRST_VOLUMES_VERSION,
    fallback: () => undefined,
    read: savedVolumesOf,
};
