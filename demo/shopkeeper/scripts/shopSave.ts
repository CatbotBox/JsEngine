import type {World} from "@jsengine/engine/core";
import {SaveData} from "@jsengine/engine/saveData";
import type {SaveDocument} from "@jsengine/engine/saveData";
import {difficultyAt, difficultyNamed, NOT_LISTED, savedDifficultyOf} from "./runOptions";
import {eventNamed, eventOf, itemNamed} from "./shopEvents";
import {addShopRecord, emptyShopRecordBook, shopRecordBookData, shopRecordBookOf} from "./shopRecords";
import type {ShopRecordBook} from "./shopRecords";
import {knownUpgradesOf} from "./shopUpgrades";
import {ShopConfig, ShopPhase, ShopRunOptions, ShopState} from "../generated/config";

export interface SavedShop {
    readonly difficulty: string;
    readonly day: number;
    readonly gold: number;
    readonly stock: readonly number[];
    readonly customersServed: number;
    readonly salesToday: number;
    readonly earnedToday: number;
    readonly spentToday: number;
    readonly rentPaid: number;
    readonly ledger: readonly string[];
    readonly upgrades: readonly string[];
    readonly event: string;
    readonly demandItem: string;
    readonly shortageItem: string;
    readonly evening: boolean | undefined;
}

interface SavedUpgradesAndDay {
    readonly upgrades: readonly string[];
    readonly event: string;
    readonly demandItem: string;
    readonly shortageItem: string;
    readonly evening: boolean | undefined;
}

const DAY_AND_STOCK_VERSION = 1;
const WHOLE_DAY_VERSION = 2;
const DIFFICULTY_VERSION = 3;
const UPGRADES_VERSION = 4;
const NOTHING_YET = 0;
const NO_LEDGER: readonly string[] = [];
const NO_UPGRADES: readonly string[] = [];
const NO_NAME = "";
const UNNAMED_DIFFICULTY = NO_NAME;
const NO_UPGRADES_AND_QUIET_DAY: SavedUpgradesAndDay = {upgrades: NO_UPGRADES, event: NO_NAME, demandItem: NO_NAME, shortageItem: NO_NAME, evening: undefined};

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isCount(value: unknown): value is number {
    return typeof value === "number" && Number.isInteger(value) && value >= NOTHING_YET;
}

function isStringList(value: unknown): value is string[] {
    return Array.isArray(value) && value.every(line => typeof line === "string");
}

function savedUpgradesAndDayOf(data: Record<string, unknown>, storedVersion: number): SavedUpgradesAndDay | undefined {
    if (storedVersion !== UPGRADES_VERSION) return NO_UPGRADES_AND_QUIET_DAY;
    const {upgrades, event, demandItem, shortageItem, evening} = data;
    if (!isStringList(upgrades) || typeof event !== "string" || typeof demandItem !== "string" || typeof shortageItem !== "string" || typeof evening !== "boolean") return undefined;
    return {upgrades, event, demandItem, shortageItem, evening};
}

function savedShopOf(data: unknown, storedVersion: number): SavedShop | undefined {
    if (!isRecord(data)) return undefined;
    const {day, gold, stock} = data;
    if (!isCount(day) || !isCount(gold) || !Array.isArray(stock) || !stock.every(isCount)) return undefined;
    if (storedVersion === DAY_AND_STOCK_VERSION) {
        return {difficulty: UNNAMED_DIFFICULTY, day, gold, stock, customersServed: NOTHING_YET, salesToday: NOTHING_YET, earnedToday: NOTHING_YET, spentToday: NOTHING_YET, rentPaid: NOTHING_YET, ledger: NO_LEDGER, ...NO_UPGRADES_AND_QUIET_DAY};
    }
    if (storedVersion !== WHOLE_DAY_VERSION && storedVersion !== DIFFICULTY_VERSION && storedVersion !== UPGRADES_VERSION) return undefined;
    const {customersServed, salesToday, earnedToday, spentToday, rentPaid, ledger} = data;
    if (!isCount(customersServed) || !isCount(salesToday) || !isCount(earnedToday) || !isCount(spentToday) || !isCount(rentPaid) || !isStringList(ledger)) return undefined;
    const difficulty = storedVersion === WHOLE_DAY_VERSION ? UNNAMED_DIFFICULTY : data.difficulty;
    const upgradesAndDay = savedUpgradesAndDayOf(data, storedVersion);
    if (typeof difficulty !== "string" || upgradesAndDay === undefined) return undefined;
    return {difficulty, day, gold, stock, customersServed, salesToday, earnedToday, spentToday, rentPaid, ledger, ...upgradesAndDay};
}

export const SHOP_DOCUMENT: SaveDocument<SavedShop | undefined> = {
    key: "shop",
    version: UPGRADES_VERSION,
    fallback: () => undefined,
    read: savedShopOf,
};

export function hasSavedShop(world: World): boolean {
    return world.resources.getOrCreate(SaveData).load(SHOP_DOCUMENT) !== undefined;
}

export function savedShopDifficulty(world: World): number | undefined {
    const saved = world.resources.getOrCreate(SaveData).load(SHOP_DOCUMENT);
    return saved === undefined ? undefined : savedDifficultyOf(world.resources.get(ShopConfig), saved.difficulty);
}

export function restoreSavedShop(world: World): void {
    const saved = world.resources.getOrCreate(SaveData).load(SHOP_DOCUMENT);
    if (saved === undefined) return;
    const config = world.resources.get(ShopConfig), state = world.resources.get(ShopState);
    state.difficulty = savedDifficultyOf(config, saved.difficulty);
    state.day = saved.day;
    state.gold = saved.gold;
    state.stock = state.stock.map((count, item) => saved.stock[item] ?? count);
    state.customersServed = saved.customersServed;
    state.salesToday = saved.salesToday;
    state.earnedToday = saved.earnedToday;
    state.spentToday = saved.spentToday;
    state.rentPaid = saved.rentPaid;
    state.ledger = [...saved.ledger];
    state.upgrades = knownUpgradesOf(config, saved.upgrades);
    state.event = eventNamed(config, saved.event);
    state.demandItem = itemNamed(config, saved.demandItem);
    state.shortageItem = itemNamed(config, saved.shortageItem);
    const dayOver = saved.evening ?? saved.rentPaid > NOTHING_YET;
    state.phase = dayOver ? ShopPhase.DayOver : ShopPhase.Waiting;
    state.message = dayOver ? `Welcome back. Day ${saved.day} is over.` : `Welcome back to day ${saved.day}.`;
}

export function saveShop(world: World): void {
    const config = world.resources.get(ShopConfig), state = world.resources.get(ShopState);
    world.resources.getOrCreate(SaveData).save(SHOP_DOCUMENT, {
        difficulty: difficultyAt(config, state.difficulty).name,
        day: state.day,
        gold: state.gold,
        stock: [...state.stock],
        customersServed: state.customersServed,
        salesToday: state.salesToday,
        earnedToday: state.earnedToday,
        spentToday: state.spentToday,
        rentPaid: state.rentPaid,
        ledger: [...state.ledger],
        upgrades: [...state.upgrades],
        event: eventOf(config, state)?.name ?? NO_NAME,
        demandItem: config.items[state.demandItem]?.name ?? NO_NAME,
        shortageItem: config.items[state.shortageItem]?.name ?? NO_NAME,
        evening: state.phase === ShopPhase.DayOver,
    });
}

export function forgetSavedShop(world: World): void {
    world.resources.getOrCreate(SaveData).remove(SHOP_DOCUMENT);
}

export interface ShopRecord {
    readonly fewestDaysToDeed: number;
}

const FIRST_RECORD_VERSION = 1;

function shopRecordOf(data: unknown, storedVersion: number): ShopRecord | undefined {
    if (storedVersion !== FIRST_RECORD_VERSION || !isRecord(data) || !isCount(data.fewestDaysToDeed)) return undefined;
    return {fewestDaysToDeed: data.fewestDaysToDeed};
}

export const SHOP_RECORD_DOCUMENT: SaveDocument<ShopRecord | undefined> = {
    key: "shopRecord",
    version: FIRST_RECORD_VERSION,
    fallback: () => undefined,
    read: shopRecordOf,
};

const FIRST_RECORDS_VERSION = 1;

function shopRecordsOf(data: unknown, storedVersion: number): ShopRecordBook | undefined {
    return storedVersion === FIRST_RECORDS_VERSION ? shopRecordBookOf(data) : undefined;
}

export const SHOP_RECORDS_DOCUMENT: SaveDocument<ShopRecordBook> = {
    key: "shopRecords",
    version: FIRST_RECORDS_VERSION,
    fallback: emptyShopRecordBook,
    read: shopRecordsOf,
    write: shopRecordBookData,
};

export function loadShopRecords(world: World): ShopRecordBook {
    const saveData = world.resources.getOrCreate(SaveData), book = saveData.load(SHOP_RECORDS_DOCUMENT);
    const older = saveData.load(SHOP_RECORD_DOCUMENT);
    if (older === undefined) return book;
    const config = world.resources.get(ShopConfig);
    if (older.fewestDaysToDeed !== NOTHING_YET) addShopRecord(book, config.olderSaveDifficulty, {days: older.fewestDaysToDeed, goldLeft: NOTHING_YET}, config.recordsPerDifficulty);
    saveData.save(SHOP_RECORDS_DOCUMENT, book);
    saveData.remove(SHOP_RECORD_DOCUMENT);
    return book;
}

export function saveShopRecords(world: World, book: ShopRecordBook): void {
    world.resources.getOrCreate(SaveData).save(SHOP_RECORDS_DOCUMENT, book);
}

export interface SavedRunOptions {
    readonly difficulty: string;
}

const FIRST_RUN_OPTIONS_VERSION = 1;
const NO_RUN_OPTIONS: SavedRunOptions = {difficulty: UNNAMED_DIFFICULTY};

function runOptionsOf(data: unknown, storedVersion: number): SavedRunOptions | undefined {
    if (storedVersion !== FIRST_RUN_OPTIONS_VERSION || !isRecord(data) || typeof data.difficulty !== "string") return undefined;
    return {difficulty: data.difficulty};
}

export const RUN_OPTIONS_DOCUMENT: SaveDocument<SavedRunOptions> = {
    key: "runOptions",
    version: FIRST_RUN_OPTIONS_VERSION,
    fallback: () => NO_RUN_OPTIONS,
    read: runOptionsOf,
};

export function applySavedRunOptions(world: World): void {
    const config = world.resources.tryGet(ShopConfig), options = world.resources.tryGet(ShopRunOptions);
    if (config === undefined || options === undefined) return;
    const difficulty = difficultyNamed(config, world.resources.getOrCreate(SaveData).load(RUN_OPTIONS_DOCUMENT).difficulty);
    if (difficulty !== NOT_LISTED) options.difficulty = difficulty;
}

export function saveRunOptions(world: World): void {
    const config = world.resources.get(ShopConfig), options = world.resources.get(ShopRunOptions);
    world.resources.getOrCreate(SaveData).save(RUN_OPTIONS_DOCUMENT, {difficulty: difficultyAt(config, options.difficulty).name});
}

export interface SavedCoaching {
    readonly on: boolean;
    readonly seen: readonly string[];
}

const FIRST_COACHING_VERSION = 1;

function savedCoachingOf(data: unknown, storedVersion: number): SavedCoaching | undefined {
    if (storedVersion !== FIRST_COACHING_VERSION || !isRecord(data) || typeof data.on !== "boolean" || !isStringList(data.seen)) return undefined;
    return {on: data.on, seen: data.seen};
}

export const COACHING_DOCUMENT: SaveDocument<SavedCoaching | undefined> = {
    key: "coaching",
    version: FIRST_COACHING_VERSION,
    fallback: () => undefined,
    read: savedCoachingOf,
};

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
