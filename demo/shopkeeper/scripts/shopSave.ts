import type {World} from "@jsengine/engine/core";
import {SaveData} from "@jsengine/engine/saveData";
import type {SaveDocument} from "@jsengine/engine/saveData";
import {NO_MANNER} from "./manners";
import {NO_REGULAR} from "./regulars";
import {isAmount, isCount, isFlag, isRecord, isText, isWhole, listOf, maybe, oneOf, recordOf} from "./savedShape";
import {difficultyAt, difficultyNamed, NOT_LISTED, savedDifficultyOf} from "./runOptions";
import {addShopRecord, emptyShopRecordBook, shopRecordBookData, shopRecordBookOf} from "./shopRecords";
import type {ShopRecordBook} from "./shopRecords";
import {NO_SPECIAL} from "./specialDays";
import {wantsGoods} from "./visitForms";
import {ShopConfig, ShopPeople, ShopPhase, ShopRunOptions, ShopState, VisitForm, Wince} from "../generated/config";
import type {GoodsCount, Visit} from "../generated/config";

const SPECIALS_VERSION = 9;
const NOTHING_YET = 0;
const LAST_TRY = 1;
const LEAST_GOLD = 1;
const NO_NAME = "";
const UNNAMED_DIFFICULTY = NO_NAME;
const LIST_GAP = "|";

const SavedHour = {
    Market: "market",
    Open: "open",
    Evening: "evening",
} as const;

type SavedHour = typeof SavedHour[keyof typeof SavedHour];

const PHASE_AT: Readonly<Record<SavedHour, ShopPhase>> = {
    [SavedHour.Market]: ShopPhase.Morning,
    [SavedHour.Open]: ShopPhase.Waiting,
    [SavedHour.Evening]: ShopPhase.DayOver,
};

const isGoods = listOf(recordOf({item: isCount, count: isCount}));

const isVisit = recordOf({
    form: oneOf(Object.values(VisitForm)), kind: isCount, regular: isWhole, special: isWhole, manner: isCount, temper: isWhole, goods: isGoods, need: isWhole, offer: isCount, limit: isCount,
    patience: isCount, startingPatience: isCount, flawed: isFlag, looked: isFlag, wince: oneOf(Object.values(Wince)), dueDay: isCount, words: isText, reply: isText,
});

const isNews = recordOf({event: isWhole, demandItem: isWhole});

const isSavedShop = recordOf({
    contents: isText,
    difficulty: isText,
    hour: oneOf(Object.values(SavedHour)),
    day: isCount,
    gold: isCount,
    stock: listOf(isCount),
    customersServed: isCount,
    salesToday: isCount,
    earnedToday: isCount,
    spentToday: isCount,
    rentPaid: isCount,
    today: recordOf({asks: isCount, stormedOut: isCount, sentAway: isCount, missed: listOf(isCount), deliveryGold: isCount, deals: isCount, bestItem: isText, bestGold: isCount}),
    run: recordOf({itemsSold: isCount, bestItem: isText, bestGold: isCount}),
    ledger: listOf(isText),
    upgrades: listOf(isText),
    event: isWhole,
    demandItem: isWhole,
    gossipCustomers: isCount,
    marketGold: listOf(isCount),
    customer: maybe(recordOf({visit: isVisit, atCounter: isFlag})),
    customerAnswered: isFlag,
    regulars: listOf(recordOf({trust: isCount, met: isFlag, lastDay: isCount, awayUntilDay: isCount, gifted: isFlag})),
    orders: listOf(recordOf({kind: isCount, regular: isWhole, special: isWhole, goods: isGoods, priceGold: isCount, dueDay: isCount})),
    tomorrow: isNews,
    rumour: isNews,
    rumourRegular: isWhole,
    special: recordOf({today: isWhole, next: isWhole, nextDay: isCount, seen: listOf(isCount), rivalFraction: isAmount, rivalCustomers: isWhole, inspectorBackDay: isCount}),
    recentWords: listOf(isText),
});

export type SavedShop = typeof isSavedShop extends (value: unknown) => value is infer T ? T : never;

interface ShopSlot {
    readonly shop: SavedShop | undefined;
}

const EMPTY_SLOT: ShopSlot = {shop: undefined};

function shopSlotOf(data: unknown, storedVersion: number): ShopSlot | undefined {
    if (storedVersion < SPECIALS_VERSION) return EMPTY_SLOT;
    return storedVersion === SPECIALS_VERSION && isSavedShop(data) ? {shop: data} : undefined;
}

export const SHOP_DOCUMENT: SaveDocument<ShopSlot> = {
    key: "shop",
    version: SPECIALS_VERSION,
    fallback: () => EMPTY_SLOT,
    read: shopSlotOf,
    write: ({shop}) => shop,
};

function contentsOf(world: World): string {
    const {items, customerKinds, dailyEvents} = world.resources.get(ShopConfig), {manners, regulars, advice, specials} = world.resources.get(ShopPeople);
    return [...[...items, ...customerKinds, ...dailyEvents, ...manners, ...regulars].map(({name}) => name), ...specials.days.map(({kind}) => kind), advice.needs.length].join(LIST_GAP);
}

function goodsListed(config: ShopConfig, goods: readonly GoodsCount[]): boolean {
    return goods.every(({item, count}) => item < config.items.length && count > NOTHING_YET);
}

function isListedOrNone(index: number, list: readonly unknown[], none: number): boolean {
    return index === none || index > none && index < list.length;
}

function isPersonListed(world: World, {kind, regular, special}: Pick<Visit, "kind" | "regular" | "special">): boolean {
    const {regulars, specials} = world.resources.get(ShopPeople);
    return kind < world.resources.get(ShopConfig).customerKinds.length && isListedOrNone(regular, regulars, NO_REGULAR) && isListedOrNone(special, specials.days, NO_SPECIAL);
}

function isPlayable(world: World, visit: Visit): boolean {
    const config = world.resources.get(ShopConfig), people = world.resources.get(ShopPeople);
    if (!isPersonListed(world, visit) || visit.manner >= people.manners.length || !isListedOrNone(visit.temper, people.manners, NO_MANNER)) return false;
    if (!goodsListed(config, visit.goods) || visit.patience < LAST_TRY || visit.patience > visit.startingPatience) return false;
    if (visit.form === VisitForm.Advice && people.advice.needs[visit.need] === undefined) return false;
    if (visit.form === VisitForm.Special) return visit.special !== NO_SPECIAL;
    if (visit.goods.length === NOTHING_YET) return visit.form === VisitForm.Advice;
    const offerFits = visit.form === VisitForm.Seller ? visit.offer >= visit.limit : visit.offer <= visit.limit;
    return offerFits && visit.offer >= LEAST_GOLD;
}

function savedShopIn(world: World): SavedShop | undefined {
    const saved = world.resources.getOrCreate(SaveData).load(SHOP_DOCUMENT).shop;
    if (saved === undefined || saved.contents !== contentsOf(world)) return undefined;
    const config = world.resources.get(ShopConfig), people = world.resources.get(ShopPeople);
    if (![saved.special.today, saved.special.next, ...saved.special.seen].every(special => isListedOrNone(special, people.specials.days, NO_SPECIAL))) return undefined;
    return isListedOrNone(saved.rumourRegular, people.regulars, NO_REGULAR) && saved.regulars.length === people.regulars.length && saved.orders.every(order => goodsListed(config, order.goods) && isPersonListed(world, order)) ? saved : undefined;
}

export function hasSavedShop(world: World): boolean {
    return savedShopIn(world) !== undefined;
}

export function savedShopDifficulty(world: World): number | undefined {
    const saved = savedShopIn(world);
    return saved === undefined ? undefined : savedDifficultyOf(world.resources.get(ShopConfig), saved.difficulty);
}

export function restoreSavedShop(world: World): void {
    const saved = savedShopIn(world);
    if (saved === undefined) return;
    const state = world.resources.get(ShopState), {contents: _, difficulty, hour, customer, customerAnswered, stock, ...rest} = structuredClone(saved), open = hour === SavedHour.Open;
    Object.assign(state, rest);
    state.difficulty = savedDifficultyOf(world.resources.get(ShopConfig), difficulty);
    state.stock = state.stock.map((count, item) => stock[item] ?? count);
    state.phase = PHASE_AT[hour];
    state.customerAnswered = customerAnswered && open;
    state.customer = customer === undefined || !open || !customerAnswered && !isPlayable(world, customer.visit) ? undefined : customer;
    if (state.customer?.atCounter === true && !customerAnswered && wantsGoods(state.customer.visit)) state.counterGoods = state.customer.visit.goods;
    state.message = hour === SavedHour.Evening ? `Welcome back. Day ${saved.day} is over.` : `Welcome back to day ${saved.day}.`;
}

function hourOf(phase: ShopPhase): SavedHour {
    switch (phase) {
        case ShopPhase.Morning:
            return SavedHour.Market;
        case ShopPhase.DayOver:
            return SavedHour.Evening;
        default:
            return SavedHour.Open;
    }
}

export function saveShop(world: World): void {
    const state = world.resources.get(ShopState);
    const {day, gold, stock, marketGold, customersServed, salesToday, earnedToday, spentToday, rentPaid, today, run, ledger, upgrades, event, demandItem, gossipCustomers} = state;
    const {customer, customerAnswered, regulars, orders, tomorrow, rumour, rumourRegular, special, recentWords} = state;
    world.resources.getOrCreate(SaveData).save(SHOP_DOCUMENT, {shop: {
        contents: contentsOf(world), difficulty: difficultyAt(world.resources.get(ShopConfig), state.difficulty).name, hour: hourOf(state.phase),
        day, gold, stock, marketGold, customersServed, salesToday, earnedToday, spentToday, rentPaid, today, run, ledger, upgrades, event, demandItem, gossipCustomers,
        customer, customerAnswered, regulars, orders, tomorrow, rumour, rumourRegular, special, recentWords,
    }});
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
    readonly begunWithoutTips: boolean;
}

const FIRST_COACHING_VERSION = 1;
const PEOPLE_COACHING_VERSION = 2;
const COACHING_VERSIONS: readonly number[] = [FIRST_COACHING_VERSION, PEOPLE_COACHING_VERSION];

const isTextList = listOf(isText);

function savedCoachingOf(data: unknown, storedVersion: number): SavedCoaching | undefined {
    if (!COACHING_VERSIONS.includes(storedVersion) || !isRecord(data) || typeof data.on !== "boolean" || !isTextList(data.seen)) return undefined;
    return {on: data.on, seen: data.seen, begunWithoutTips: storedVersion === FIRST_COACHING_VERSION && !data.on && data.seen.length === NOTHING_YET};
}

export const COACHING_DOCUMENT: SaveDocument<SavedCoaching | undefined> = {
    key: "coaching",
    version: PEOPLE_COACHING_VERSION,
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
    if (storedVersion !== FIRST_GOALS_VERSION || !isRecord(data) || !isTextList(data.earned)) return undefined;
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
