import type {World} from "@jsengine/engine/core";
import {SaveData} from "@jsengine/engine/saveData";
import type {SaveDocument} from "@jsengine/engine/saveData";
import {difficultyAt, difficultyNamed, NOT_LISTED, savedDifficultyOf} from "./runOptions";
import {eventNamed, eventOf, itemNamed} from "./shopEvents";
import {addShopRecord, emptyShopRecordBook, shopRecordBookData, shopRecordBookOf} from "./shopRecords";
import type {ShopRecordBook} from "./shopRecords";
import {isItemUnlocked, knownUpgradesOf, meetsRequirement, upgradeTotalsOf} from "./shopUpgrades";
import {ShopConfig, ShopPhase, ShopRunOptions, ShopState} from "../generated/config";
import type {CustomerNotes, DayNotes, RunTotals} from "../generated/config";

export interface SavedCustomer {
    readonly kind: string;
    readonly item: string;
    readonly offer: number;
    readonly highestPrice: number;
    readonly patience: number;
    readonly startingPatience: number;
    readonly reply: string;
    readonly atCounter: boolean;
}

interface SavedVisit {
    readonly customer: SavedCustomer | undefined;
    readonly customerAnswered: boolean;
}

export interface SavedShop extends SavedVisit {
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
    readonly today: DayNotes;
    readonly run: RunTotals;
}

interface SavedNotes {
    readonly today: DayNotes;
    readonly run: RunTotals;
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
const NOTES_VERSION = 5;
const RUSH_VERSION = 6;
const CUSTOMER_VERSION = 7;
const NOTES_VERSIONS: readonly number[] = [NOTES_VERSION, RUSH_VERSION, CUSTOMER_VERSION];
const UPGRADES_VERSIONS: readonly number[] = [UPGRADES_VERSION, ...NOTES_VERSIONS];
const WHOLE_DAY_VERSIONS: readonly number[] = [WHOLE_DAY_VERSION, DIFFICULTY_VERSION, ...UPGRADES_VERSIONS];
const NOTHING_YET = 0;
const LOWEST_OFFER_GOLD = 1;
const LAST_TRY = 1;
const NO_LEDGER: readonly string[] = [];
const NO_UPGRADES: readonly string[] = [];
const NO_NAME = "";
const UNNAMED_DIFFICULTY = NO_NAME;
const NO_VISIT: SavedVisit = {customer: undefined, customerAnswered: false};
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
    if (!UPGRADES_VERSIONS.includes(storedVersion)) return NO_UPGRADES_AND_QUIET_DAY;
    const {upgrades, event, demandItem, shortageItem, evening} = data;
    if (!isStringList(upgrades) || typeof event !== "string" || typeof demandItem !== "string" || typeof shortageItem !== "string" || typeof evening !== "boolean") return undefined;
    return {upgrades, event, demandItem, shortageItem, evening};
}

function notesStartingWith(itemsSold: number): SavedNotes {
    return {
        today: {asks: NOTHING_YET, stormedOut: NOTHING_YET, sentAway: NOTHING_YET, missed: [], rushGold: NOTHING_YET, bestItem: NO_NAME, bestGold: NOTHING_YET},
        run: {itemsSold, bestItem: NO_NAME, bestGold: NOTHING_YET},
    };
}

function savedNotesOf({today, run}: Record<string, unknown>, storedVersion: number): SavedNotes | undefined {
    if (!isRecord(today) || !isRecord(run)) return undefined;
    const {asks, stormedOut, sentAway, missed} = today, {itemsSold} = run;
    if (!isCount(asks) || !isCount(stormedOut) || !isCount(sentAway) || !Array.isArray(missed) || !missed.every(isCount) || !isCount(itemsSold)) return undefined;
    const rushGold = storedVersion === NOTES_VERSION ? NOTHING_YET : today.rushGold;
    if (!isCount(rushGold) || typeof today.bestItem !== "string" || !isCount(today.bestGold) || typeof run.bestItem !== "string" || !isCount(run.bestGold)) return undefined;
    return {today: {asks, stormedOut, sentAway, missed, rushGold, bestItem: today.bestItem, bestGold: today.bestGold}, run: {itemsSold, bestItem: run.bestItem, bestGold: run.bestGold}};
}

function savedCustomerOf(customer: unknown): SavedCustomer | undefined {
    if (!isRecord(customer)) return undefined;
    const {kind, item, offer, highestPrice, patience, startingPatience, reply, atCounter} = customer;
    if (typeof kind !== "string" || typeof item !== "string" || typeof reply !== "string" || typeof atCounter !== "boolean") return undefined;
    if (!isCount(offer) || !isCount(highestPrice) || !isCount(patience) || !isCount(startingPatience)) return undefined;
    if (offer < LOWEST_OFFER_GOLD || offer > highestPrice || patience < LAST_TRY || patience > startingPatience) return undefined;
    return {kind, item, offer, highestPrice, patience, startingPatience, reply, atCounter};
}

function savedVisitOf({customer, customerAnswered}: Record<string, unknown>, storedVersion: number): SavedVisit | undefined {
    if (storedVersion !== CUSTOMER_VERSION) return NO_VISIT;
    return typeof customerAnswered === "boolean" ? {customer: savedCustomerOf(customer), customerAnswered} : undefined;
}

function savedShopOf(data: unknown, storedVersion: number): SavedShop | undefined {
    if (!isRecord(data)) return undefined;
    const {day, gold, stock} = data;
    if (!isCount(day) || !isCount(gold) || !Array.isArray(stock) || !stock.every(isCount)) return undefined;
    if (storedVersion === DAY_AND_STOCK_VERSION) {
        return {difficulty: UNNAMED_DIFFICULTY, day, gold, stock, customersServed: NOTHING_YET, salesToday: NOTHING_YET, earnedToday: NOTHING_YET, spentToday: NOTHING_YET, rentPaid: NOTHING_YET, ledger: NO_LEDGER, ...NO_UPGRADES_AND_QUIET_DAY, ...notesStartingWith(NOTHING_YET), ...NO_VISIT};
    }
    if (!WHOLE_DAY_VERSIONS.includes(storedVersion)) return undefined;
    const {customersServed, salesToday, earnedToday, spentToday, rentPaid, ledger} = data;
    if (!isCount(customersServed) || !isCount(salesToday) || !isCount(earnedToday) || !isCount(spentToday) || !isCount(rentPaid) || !isStringList(ledger)) return undefined;
    const difficulty = storedVersion === WHOLE_DAY_VERSION ? UNNAMED_DIFFICULTY : data.difficulty;
    const upgradesAndDay = savedUpgradesAndDayOf(data, storedVersion);
    const notes = NOTES_VERSIONS.includes(storedVersion) ? savedNotesOf(data, storedVersion) : notesStartingWith(salesToday);
    const visit = savedVisitOf(data, storedVersion);
    if (typeof difficulty !== "string" || upgradesAndDay === undefined || notes === undefined || visit === undefined) return undefined;
    return {difficulty, day, gold, stock, customersServed, salesToday, earnedToday, spentToday, rentPaid, ledger, ...upgradesAndDay, ...notes, ...visit};
}

export const SHOP_DOCUMENT: SaveDocument<SavedShop | undefined> = {
    key: "shop",
    version: CUSTOMER_VERSION,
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

function returningCustomerOf(config: ShopConfig, state: ShopState, saved: SavedCustomer): CustomerNotes | undefined {
    const kind = config.customerKinds.findIndex(({name}) => name === saved.kind), item = itemNamed(config, saved.item);
    const visitor = config.customerKinds[kind];
    if (visitor === undefined || !meetsRequirement(state, visitor.requires) || !isItemUnlocked(config, state, item)) return undefined;
    if (saved.startingPatience > visitor.patience.most + upgradeTotalsOf(config, state).patience) return undefined;
    return {...saved, kind, item};
}

function savedCustomerNotesOf(config: ShopConfig, notes: CustomerNotes): SavedCustomer {
    return {...notes, kind: config.customerKinds[notes.kind]?.name ?? NO_NAME, item: config.items[notes.item]?.name ?? NO_NAME};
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
    state.today = {...saved.today, missed: [...saved.today.missed]};
    state.run = {...saved.run};
    state.ledger = [...saved.ledger];
    state.upgrades = knownUpgradesOf(config, saved.upgrades);
    state.event = eventNamed(config, saved.event);
    state.demandItem = itemNamed(config, saved.demandItem);
    state.shortageItem = itemNamed(config, saved.shortageItem);
    const dayOver = saved.evening ?? saved.rentPaid > NOTHING_YET;
    state.phase = dayOver ? ShopPhase.DayOver : ShopPhase.Waiting;
    state.customerAnswered = saved.customerAnswered && !dayOver;
    state.customer = saved.customer === undefined || saved.customerAnswered || dayOver ? undefined : returningCustomerOf(config, state, saved.customer);
    if (state.customer?.atCounter === true) state.counterItem = state.customer.item;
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
        today: {...state.today, missed: [...state.today.missed]},
        run: {...state.run},
        customer: state.customer === undefined ? undefined : savedCustomerNotesOf(config, state.customer),
        customerAnswered: state.customerAnswered,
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

export function forgetShopRecords(world: World): void {
    const saveData = world.resources.getOrCreate(SaveData);
    saveData.remove(SHOP_RECORDS_DOCUMENT);
    saveData.remove(SHOP_RECORD_DOCUMENT);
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

export interface SavedDisplay {
    readonly fullscreen: boolean;
}

const FIRST_DISPLAY_VERSION = 1;
const WINDOWED: SavedDisplay = {fullscreen: false};

function savedDisplayOf(data: unknown, storedVersion: number): SavedDisplay | undefined {
    if (storedVersion !== FIRST_DISPLAY_VERSION || !isRecord(data) || typeof data.fullscreen !== "boolean") return undefined;
    return {fullscreen: data.fullscreen};
}

export const DISPLAY_DOCUMENT: SaveDocument<SavedDisplay> = {
    key: "display",
    version: FIRST_DISPLAY_VERSION,
    fallback: () => WINDOWED,
    read: savedDisplayOf,
};

export interface SavedGoals {
    readonly earned: readonly string[];
}

const FIRST_GOALS_VERSION = 1;

function savedGoalsOf(data: unknown, storedVersion: number): SavedGoals | undefined {
    if (storedVersion !== FIRST_GOALS_VERSION || !isRecord(data) || !isStringList(data.earned)) return undefined;
    return {earned: data.earned};
}

export const GOALS_DOCUMENT: SaveDocument<SavedGoals | undefined> = {
    key: "goals",
    version: FIRST_GOALS_VERSION,
    fallback: () => undefined,
    read: savedGoalsOf,
};

export type SavedDecor = Readonly<Record<string, string>>;

const FIRST_DECOR_VERSION = 1;
const NO_DECOR: SavedDecor = {};

function isTextRecord(value: unknown): value is Record<string, string> {
    return isRecord(value) && Object.values(value).every(name => typeof name === "string");
}

function savedDecorOf(data: unknown, storedVersion: number): SavedDecor | undefined {
    return storedVersion === FIRST_DECOR_VERSION && isTextRecord(data) ? data : undefined;
}

export const DECOR_DOCUMENT: SaveDocument<SavedDecor> = {
    key: "decor",
    version: FIRST_DECOR_VERSION,
    fallback: () => NO_DECOR,
    read: savedDecorOf,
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
