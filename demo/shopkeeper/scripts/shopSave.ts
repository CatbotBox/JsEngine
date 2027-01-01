import type {World} from "@jsengine/engine/core";
import {
    SAVED_AMOUNT, SAVED_COUNT, SAVED_FLAG, SAVED_TEXT, saveDataOf, savedChoice, savedDocument, savedGuard, savedList, savedMap, savedOptional, savedRecord, savedSet,
} from "@jsengine/engine/saveData";
import type {SavedIn} from "@jsengine/engine/saveData";
import {NO_MANNER} from "./manners";
import {NO_REGULAR} from "./regulars";
import {difficultyAt, difficultyNamed, NOT_LISTED} from "./runOptions";
import {emptyShopRecordBook, SHOP_RECORD_BOOK} from "./shopRecords";
import type {ShopRecordBook} from "./shopRecords";
import {NO_SPECIAL} from "./specialDays";
import {isFairKnown} from "./townFair";
import {wantsGoods} from "./visitForms";
import {ShopConfig, ShopPeople, ShopPhase, ShopRunOptions, ShopState, VisitForm, Wince} from "../generated/resources";
import type {GoodsCount, Visit} from "../generated/resources";

const FAIR_VERSION = 10;
const PEOPLE_COACHING_VERSION = 2;
const NOTHING_YET = 0;
const LAST_TRY = 1;
const LEAST_GOLD = 1;
const UNNAMED_DIFFICULTY = "";
const LIST_GAP = "|";

const SavedHour = {
    Market: "market",
    Open: "open",
    Auction: "auction",
    Evening: "evening",
} as const;

type SavedHour = typeof SavedHour[keyof typeof SavedHour];

const PHASE_AT: Readonly<Record<SavedHour, ShopPhase>> = {
    [SavedHour.Market]: ShopPhase.Morning,
    [SavedHour.Open]: ShopPhase.Waiting,
    [SavedHour.Auction]: ShopPhase.Auction,
    [SavedHour.Evening]: ShopPhase.DayOver,
};

const NONE_OR_INDEX = savedGuard("a whole number", (data): data is number => Number.isInteger(data));
const TEXTS = savedList(SAVED_TEXT);
const COUNTS = savedList(SAVED_COUNT);
const GOODS = savedList(savedRecord({item: SAVED_COUNT, count: SAVED_COUNT}));
const PAID_RANGE = savedRecord({lowest: SAVED_AMOUNT, highest: SAVED_AMOUNT});
const NEWS = savedRecord({event: NONE_OR_INDEX, demandItem: NONE_OR_INDEX});

const VISIT = savedRecord({
    form: savedChoice(Object.values(VisitForm)), kind: SAVED_COUNT, regular: NONE_OR_INDEX, special: NONE_OR_INDEX, manner: SAVED_COUNT, temper: NONE_OR_INDEX, goods: GOODS, need: NONE_OR_INDEX,
    offer: SAVED_COUNT, limit: SAVED_COUNT, patience: SAVED_COUNT, startingPatience: SAVED_COUNT, flawed: SAVED_FLAG, looked: SAVED_FLAG, wince: savedChoice(Object.values(Wince)), dueDay: SAVED_COUNT,
    words: SAVED_TEXT, reply: SAVED_TEXT,
});

const SHOP = savedRecord({
    contents: SAVED_TEXT,
    difficulty: SAVED_TEXT,
    hour: savedChoice(Object.values(SavedHour)),
    day: SAVED_COUNT,
    gold: SAVED_COUNT,
    stock: COUNTS,
    customersServed: SAVED_COUNT,
    salesToday: SAVED_COUNT,
    earnedToday: SAVED_COUNT,
    spentToday: SAVED_COUNT,
    rentPaid: SAVED_COUNT,
    today: savedRecord({asks: SAVED_COUNT, stormedOut: SAVED_COUNT, sentAway: SAVED_COUNT, missed: COUNTS, deliveryGold: SAVED_COUNT, bestItem: SAVED_TEXT, bestGold: SAVED_COUNT, deals: SAVED_COUNT}),
    run: savedRecord({itemsSold: SAVED_COUNT, bestItem: SAVED_TEXT, bestGold: SAVED_COUNT}),
    ledger: TEXTS,
    upgrades: TEXTS,
    event: NONE_OR_INDEX,
    demandItem: NONE_OR_INDEX,
    gossipCustomers: SAVED_COUNT,
    marketGold: COUNTS,
    customer: savedOptional(savedRecord({visit: VISIT, atCounter: SAVED_FLAG})),
    customerAnswered: SAVED_FLAG,
    regulars: savedList(savedRecord({trust: SAVED_COUNT, met: SAVED_FLAG, lastDay: SAVED_COUNT, awayUntilDay: SAVED_COUNT, gifted: SAVED_FLAG})),
    orders: savedList(savedRecord({kind: SAVED_COUNT, regular: NONE_OR_INDEX, special: NONE_OR_INDEX, goods: GOODS, priceGold: SAVED_COUNT, dueDay: SAVED_COUNT})),
    tomorrow: NEWS,
    rumour: NEWS,
    rumourRegular: NONE_OR_INDEX,
    special: savedRecord({
        today: NONE_OR_INDEX, next: NONE_OR_INDEX, nextDay: SAVED_COUNT, seen: COUNTS, rivalFraction: SAVED_AMOUNT, rivalCustomers: NONE_OR_INDEX, inspectorBackDay: SAVED_COUNT,
    }),
    fair: savedRecord({
        order: COUNTS, lastYear: savedList(savedRecord({wanted: PAID_RANGE, other: PAID_RANGE})),
        lot: savedOptional(savedRecord({item: SAVED_COUNT, count: SAVED_COUNT, lowestGold: SAVED_COUNT, limits: COUNTS, bids: COUNTS})),
    }),
    recentWords: TEXTS,
});

export type SavedShop = SavedIn<typeof SHOP>;

export const SHOP_DOCUMENT = savedDocument("shop", savedOptional(SHOP), () => undefined, FAIR_VERSION);
export const SHOP_RECORDS_DOCUMENT = savedDocument("shopRecords", SHOP_RECORD_BOOK, emptyShopRecordBook);
export const RUN_OPTIONS_DOCUMENT = savedDocument("runOptions", savedRecord({difficulty: SAVED_TEXT}), () => ({difficulty: UNNAMED_DIFFICULTY}));
export const COACHING_DOCUMENT = savedDocument("coaching", savedRecord({seen: savedSet(SAVED_TEXT)}), () => ({seen: new Set<string>()}), PEOPLE_COACHING_VERSION);
export const GOALS_DOCUMENT = savedDocument("goals", savedRecord({earned: savedSet(SAVED_TEXT)}), () => ({earned: new Set<string>()}));
export const DECOR_DOCUMENT = savedDocument("decor", savedMap(SAVED_TEXT), () => new Map());

function contentsOf(world: World): string {
    const {items, customerKinds, dailyEvents} = world.resources.get(ShopConfig), {manners, regulars, advice, specials, fair} = world.resources.get(ShopPeople);
    return [...[...items, ...customerKinds, ...dailyEvents, ...manners, ...regulars, ...fair.crowds].map(({name}) => name), ...specials.days.map(({kind}) => kind), advice.needs.length].join(LIST_GAP);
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
    const saved = saveDataOf(world).load(SHOP_DOCUMENT);
    if (saved === undefined || saved.contents !== contentsOf(world)) return undefined;
    const config = world.resources.get(ShopConfig), people = world.resources.get(ShopPeople);
    if (difficultyNamed(config, saved.difficulty) === NOT_LISTED) return undefined;
    if (![saved.special.today, saved.special.next, ...saved.special.seen].every(special => isListedOrNone(special, people.specials.days, NO_SPECIAL))) return undefined;
    if (!isFairKnown(config, people, saved.day, saved.hour !== SavedHour.Market, saved.fair) || saved.hour === SavedHour.Auction && saved.fair.lot === undefined) return undefined;
    return isListedOrNone(saved.rumourRegular, people.regulars, NO_REGULAR) && saved.regulars.length === people.regulars.length && saved.orders.every(order => goodsListed(config, order.goods) && isPersonListed(world, order)) ? saved : undefined;
}

export function hasSavedShop(world: World): boolean {
    return savedShopIn(world) !== undefined;
}

export function savedShopDifficulty(world: World): number | undefined {
    const saved = savedShopIn(world);
    return saved === undefined ? undefined : difficultyNamed(world.resources.get(ShopConfig), saved.difficulty);
}

export function restoreSavedShop(world: World): void {
    const saved = savedShopIn(world);
    if (saved === undefined) return;
    const state = world.resources.get(ShopState), {contents: _, difficulty, hour, customer, customerAnswered, stock, ...rest} = saved, open = hour === SavedHour.Open;
    Object.assign(state, rest);
    state.difficulty = difficultyNamed(world.resources.get(ShopConfig), difficulty);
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
        case ShopPhase.Auction:
            return SavedHour.Auction;
        case ShopPhase.DayOver:
            return SavedHour.Evening;
        default:
            return SavedHour.Open;
    }
}

export function saveShop(world: World): void {
    const state = world.resources.get(ShopState);
    saveDataOf(world).save(SHOP_DOCUMENT, {...state, contents: contentsOf(world), difficulty: difficultyAt(world.resources.get(ShopConfig), state.difficulty).name, hour: hourOf(state.phase)});
}

export function forgetSavedShop(world: World): void {
    saveDataOf(world).remove(SHOP_DOCUMENT);
}

export function loadShopRecords(world: World): ShopRecordBook {
    return saveDataOf(world).load(SHOP_RECORDS_DOCUMENT);
}

export function saveShopRecords(world: World, book: ShopRecordBook): void {
    saveDataOf(world).save(SHOP_RECORDS_DOCUMENT, book);
}

export function forgetShopRecords(world: World): void {
    saveDataOf(world).remove(SHOP_RECORDS_DOCUMENT);
}

export function applySavedRunOptions(world: World): void {
    const config = world.resources.tryGet(ShopConfig), options = world.resources.tryGet(ShopRunOptions);
    if (config === undefined || options === undefined) return;
    const difficulty = difficultyNamed(config, saveDataOf(world).load(RUN_OPTIONS_DOCUMENT).difficulty);
    if (difficulty !== NOT_LISTED) options.difficulty = difficulty;
}

export function saveRunOptions(world: World): void {
    const config = world.resources.get(ShopConfig), options = world.resources.get(ShopRunOptions);
    saveDataOf(world).save(RUN_OPTIONS_DOCUMENT, {difficulty: difficultyAt(config, options.difficulty).name});
}
