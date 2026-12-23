import type {Random} from "@jsengine/engine/math";
import {CONFIG_FILE, PEOPLE_FILE} from "./configFile";
import {goodsCountOf, listPriceOf, requireItemNamed, stockOf, totalOver, unitsIn} from "./goods";
import {leaningOf, mannerNamed, NO_MANNER, priceMannerOf, requireMannerNamed, temperMannerOf} from "./manners";
import {amountIn, countIn, happens, pickedByWeight, pickedOf} from "./picking";
import {canVisit, NO_REGULAR} from "./regulars";
import {customersPerDayOf, highestPriceFactorOf, kindWeightOf} from "./shopEvents";
import {isItemSold, isItemUnlocked, meetsRequirement, shelfCapacityOf, upgradeTotalsOf} from "./shopUpgrades";
import {freshTemplate, wordsFor} from "./visitWords";
import {Visit, VisitForm, Wince} from "../generated/config";
import type {AdviceNeed, CustomerKind, GoodsCount, Manner, ShopConfig, ShopOrder, ShopPeople, ShopState} from "../generated/config";

export const NO_NEED = -1;

const NONE = 0;
const ONE = 1;
const PAIR = 2;
const LEAST_GOLD = 1;
const FULL_PRICE = 1;
const PLAIN_MANNER = "plain";
const SHIFTY_MANNER = "bluffing";
const FIRST_FORMS: readonly VisitForm[] = [VisitForm.Lot, VisitForm.Seller, VisitForm.Advice, VisitForm.Order];
const ROLLED_FORMS = [VisitForm.Single, VisitForm.Lot, VisitForm.Seller, VisitForm.Advice, VisitForm.Order] as const;

type RolledForm = typeof ROLLED_FORMS[number];

const FirstKind = {
    Form: "form",
    Regular: "regular",
    Manner: "manner",
} as const;

interface Introduction {
    readonly kind: typeof FirstKind[keyof typeof FirstKind];
    readonly form: VisitForm;
    readonly manner: number;
}

interface Shop {
    readonly config: ShopConfig;
    readonly people: ShopPeople;
    readonly state: ShopState;
    readonly random: Random;
}

export function wantedItemsOf(config: ShopConfig, kind: CustomerKind): number[] {
    if (kind.wants.length === NONE) throw new Error(`${CONFIG_FILE}: customer kind "${kind.name}" wants no items`);
    return kind.wants.map(name => requireItemNamed(config, name, `customer kind "${kind.name}"`));
}

function soldWantsOf({config, state}: Shop, kind: CustomerKind): number[] {
    return wantedItemsOf(config, kind).filter(item => isItemSold(config, state, item));
}

export function requireValidCustomerKinds(config: ShopConfig): void {
    if (config.customerKinds.length === NONE) throw new Error(`${CONFIG_FILE}: customerKinds is empty`);
    if (!config.customerKinds.some(kind => kind.weight > NONE)) throw new Error(`${CONFIG_FILE}: no customer kind has a weight above 0`);
    for (const kind of config.customerKinds) wantedItemsOf(config, kind);
    const opensWithVisitors = config.customerKinds.some(kind => kind.weight > NONE && kind.requires === undefined
        && wantedItemsOf(config, kind).some(item => config.items[item].requires === undefined));
    if (!opensWithVisitors) throw new Error(`${CONFIG_FILE}: no customer kind visits a new shop: give one kind a weight above 0, no requires and an item that needs no upgrade`);
}

export function requireValidVisits(config: ShopConfig, people: ShopPeople): void {
    for (const manner of people.manners) {
        if ([manner.openings, manner.closeReplies, manner.steepReplies].some(lines => lines.length === NONE)) throw new Error(`${PEOPLE_FILE}: the manner "${manner.name}" needs openings, closeReplies and steepReplies`);
    }
    if (!people.manners.some(manner => manner.fromDay <= ONE && manner.weight > NONE)) throw new Error(`${PEOPLE_FILE}: no manner is there on day 1`);
    requireMannerNamed(people, PLAIN_MANNER, "every order");
    requireMannerNamed(people, SHIFTY_MANNER, "every shifty seller");
    for (const {price, temper} of people.pairs) for (const name of [price, temper]) requireMannerNamed(people, name, "a pair");
    for (const need of people.advice.needs) for (const name of [...need.good, ...need.fair]) requireItemNamed(config, name, `${PEOPLE_FILE}: the advice "${need.words}"`);
}

function introductionsOn(people: ShopPeople, day: number): Introduction[] {
    const forms = FIRST_FORMS.filter(form => people.forms[form as RolledForm].fromDay === day);
    const firstRegularDay = Math.min(...people.regulars.map(({fromDay}) => fromDay));
    return [
        ...forms.map(form => ({kind: FirstKind.Form, form, manner: NO_MANNER})),
        ...firstRegularDay === day ? [{kind: FirstKind.Regular, form: VisitForm.Single, manner: NO_MANNER}] : [],
        ...people.manners.flatMap(({fromDay}, manner) => fromDay === day && day > ONE ? [{kind: FirstKind.Manner, form: VisitForm.Single, manner}] : []),
    ];
}

function dueOrderOf(state: ShopState): ShopOrder | undefined {
    return state.orders.find(({dueDay}) => dueDay <= state.day);
}

function visitingKindsOf(shop: Shop): number[] {
    return shop.config.customerKinds.flatMap((kind, index) => meetsRequirement(shop.state, kind.requires) && soldWantsOf(shop, kind).length !== NONE ? [index] : []);
}

function pickedKindOf(shop: Shop, weightOf: (kind: CustomerKind) => number): number {
    const {config, state, random} = shop;
    const kind = pickedByWeight(visitingKindsOf(shop), each => kindWeightOf(config, state, each) * weightOf(config.customerKinds[each]), random);
    if (kind === undefined) throw new Error(`${CONFIG_FILE}: no customer kind can visit the shop with its upgrades (${state.upgrades.join(", ")})`);
    return kind;
}

function pickedMannerOf({config, people, state, random}: Shop, kind: number, regular: number): number {
    const known = (manner: Manner | undefined): boolean => manner !== undefined && manner.fromDay <= state.day;
    const own = regular === NO_REGULAR ? [] : people.regulars[regular].manners.map(({manner, weight}) => ({manner: mannerNamed(people, manner), weight})).filter(({manner}) => known(people.manners[manner]));
    const choices = own.length !== NONE ? own : people.manners.map((manner, index) => ({manner: index, weight: known(manner) ? manner.weight * leaningOf(people, config.customerKinds[kind].name, manner.name) : NONE}));
    return pickedByWeight(choices, ({weight}) => weight, random)?.manner ?? mannerNamed(people, PLAIN_MANNER);
}

function adviceNeedsOf({config, people, state}: Shop): number[] {
    return people.advice.needs.flatMap((need, index) => need.good.some(name => isItemUnlocked(config, state, requireItemNamed(config, name, PEOPLE_FILE))) ? [index] : []);
}

function pickedFormOf(shop: Shop): RolledForm {
    const {people, state, random} = shop;
    const weightOf = (form: RolledForm): number => {
        const {fromDay, weight} = people.forms[form];
        if (state.day < fromDay || form === VisitForm.Order && state.orders.length !== NONE || form === VisitForm.Advice && adviceNeedsOf(shop).length === NONE) return NONE;
        return weight;
    };
    return pickedByWeight(ROLLED_FORMS, weightOf, random) ?? VisitForm.Single;
}

function pickedRegularOf({people, state, random}: Shop): number {
    const visitors = people.regulars.flatMap((_, regular) => canVisit(people, state, regular) ? [regular] : []);
    return pickedByWeight(visitors, regular => people.trust.visitWeights[state.regulars[regular].trust], random) ?? NO_REGULAR;
}

function likedItemsOf(shop: Shop, kind: number, regular: number): number[] {
    const {config, people, state} = shop, wanted = soldWantsOf(shop, config.customerKinds[kind]);
    if (regular === NO_REGULAR) return wanted;
    const liked = people.regulars[regular].likes.map(name => requireItemNamed(config, name, PEOPLE_FILE)).filter(item => isItemSold(config, state, item));
    return liked.length === NONE ? wanted : liked;
}

interface LotSize {
    readonly units: number;
    readonly secondItemChance: number;
    readonly mostListGold: number;
}

function pickedLotOf({config, state, random}: Shop, items: readonly number[], {units, secondItemChance, mostListGold}: LotSize): GoodsCount[] {
    const first = pickedOf(items, random), others = items.filter(item => item !== first), capacity = shelfCapacityOf(config, state);
    const second = others.length !== NONE && units > ONE && happens(secondItemChance, random) ? pickedOf(others, random) : undefined;
    const goods = second === undefined ? [goodsCountOf(first)] : [goodsCountOf(first), goodsCountOf(second)];
    while (unitsIn(goods) < units) {
        const {price} = config.items[goods[NONE].item], open = goods.filter(({count}) => count < capacity);
        if (open.length === NONE || listPriceOf(config, goods) + price > mostListGold) break;
        pickedOf(open, random).count++;
    }
    return goods;
}

function limitOf({config, people, state, random}: Shop, visit: Visit, formFactor: number): number {
    const {limitFraction} = config.customerKinds[visit.kind], trustFactor = visit.regular === NO_REGULAR ? FULL_PRICE : people.trust.priceFactors[state.regulars[visit.regular].trust];
    const worthGold = totalOver(visit.goods, item => config.items[item].price * config.items[item].leeway * highestPriceFactorOf(config, state, item));
    const factor = amountIn(limitFraction, random) * amountIn(priceMannerOf(people, visit).limitFraction, random) * trustFactor * formFactor;
    return Math.max(LEAST_GOLD, Math.round(worthGold * factor));
}

function openingOfferOf({config, people, state}: Shop, {goods, limit, regular}: Visit, openingFraction: number): number {
    const trusts = regular !== NO_REGULAR && state.regulars[regular].trust >= people.trust.newsFrom;
    const fairGold = trusts ? Math.floor(listPriceOf(config, goods) * people.trust.trustedOfferFraction) : NONE;
    return Math.min(limit, Math.max(LEAST_GOLD, fairGold, Math.round(limit * openingFraction)));
}

function giveTries({config, state}: Shop, visit: Visit, tries: number): void {
    visit.patience = Math.max(ONE, tries + upgradeTotalsOf(config, state).patience);
    visit.startingPatience = visit.patience;
}

function rollWince({people, state, random}: Shop, visit: Visit): void {
    if (state.day >= people.wincesFromDay && happens(priceMannerOf(people, visit).winceChance, random)) visit.wince = Wince.Coming;
}

function rollBuyer(shop: Shop, visit: Visit, form: VisitForm, introducedManner: number): Visit {
    const {config, people, state, random} = shop, liked = likedItemsOf(shop, visit.kind, visit.regular), introduced = introducedManner !== NO_MANNER;
    const buysTwo = visit.regular !== NO_REGULAR && state.regulars[visit.regular].trust >= people.trust.most && happens(people.trust.doubleChance, random);
    const lot = form === VisitForm.Lot, {secondItemChance, mostListGold, limitFactor} = people.lot;
    visit.form = form;
    visit.goods = pickedLotOf(shop, liked, {units: lot ? countIn(people.lot.units, random) : buysTwo ? PAIR : ONE, secondItemChance: lot ? secondItemChance : NONE, mostListGold});
    visit.manner = introduced ? introducedManner : pickedMannerOf(shop, visit.kind, visit.regular);
    const pairs = people.pairs.filter(({price, temper}) => [price, temper].every(name => leaningOf(people, config.customerKinds[visit.kind].name, name) > NONE));
    const pair = !introduced && visit.regular === NO_REGULAR && state.day >= people.pairsFromDay && pairs.length !== NONE && happens(people.pairChance, random) ? pickedOf(pairs, random) : undefined;
    if (pair !== undefined) {
        visit.manner = mannerNamed(people, pair.price);
        visit.temper = mannerNamed(people, pair.temper);
    }
    const priceManner = priceMannerOf(people, visit), temper = temperMannerOf(people, visit);
    visit.limit = limitOf(shop, visit, unitsIn(visit.goods) > ONE ? limitFactor : FULL_PRICE);
    visit.offer = openingOfferOf(shop, visit, amountIn(priceManner.openingFraction, random));
    giveTries(shop, visit, countIn(temper.patience, random) + config.customerKinds[visit.kind].patience);
    rollWince(shop, visit);
    const disguised = !introduced && priceManner.disguises.length !== NONE && state.day >= people.disguisesFromDay && happens(people.disguiseChance, random);
    const templates = pair?.openings ?? (disguised ? priceManner.disguises : priceManner.openings);
    visit.words = wordsFor(config, visit, introduced ? priceManner.firstWords : freshTemplate(people, state, templates, random));
    return visit;
}

function rollSeller(shop: Shop, visit: Visit): Visit {
    const {config, people: {seller}, people, state, random} = shop, all = config.items.map((_, item) => item);
    const locked = all.filter(item => !isItemUnlocked(config, state, item)), unlocked = all.filter(item => isItemUnlocked(config, state, item));
    const item = pickedOf(locked.length !== NONE && happens(seller.lockedChance, random) ? locked : unlocked, random), {cost} = config.items[item];
    visit.form = VisitForm.Seller;
    visit.goods = [goodsCountOf(item)];
    visit.offer = Math.max(LEAST_GOLD, Math.round(cost * amountIn(seller.askFraction, random)));
    visit.limit = Math.min(visit.offer, Math.max(LEAST_GOLD, Math.round(cost * amountIn(seller.lowestFraction, random))));
    visit.flawed = happens(seller.flawChance, random);
    giveTries(shop, visit, countIn(seller.patience, random));
    const shifty = happens(visit.flawed ? seller.shiftyWhenFlawed : seller.shiftyWhenSound, random);
    if (shifty) visit.manner = mannerNamed(people, SHIFTY_MANNER);
    visit.words = wordsFor(config, visit, freshTemplate(people, state, shifty ? seller.shiftyOpenings : seller.openings, random));
    return visit;
}

function rollAdvice(shop: Shop, visit: Visit): Visit {
    const {people, state, random} = shop, needs = adviceNeedsOf(shop), unheard = needs.filter(need => !state.recentWords.includes(people.advice.needs[need].words));
    visit.form = VisitForm.Advice;
    visit.need = pickedOf(unheard.length === NONE ? needs : unheard, random);
    giveTries(shop, visit, countIn(people.advice.patience, random));
    rollWince(shop, visit);
    visit.words = freshTemplate(people, state, [people.advice.needs[visit.need].words], random);
    return visit;
}

function rollOrder(shop: Shop, visit: Visit): Visit {
    const {config, people: {order}, people, state, random} = shop, unlocked = config.items.flatMap((_, item) => isItemUnlocked(config, state, item) ? [item] : []);
    const liked = visit.regular === NO_REGULAR ? [] : likedItemsOf(shop, visit.kind, visit.regular).filter(item => unlocked.includes(item));
    visit.form = VisitForm.Order;
    visit.goods = pickedLotOf(shop, liked.length === NONE ? unlocked : liked, {units: countIn(order.units, random), secondItemChance: order.secondItemChance, mostListGold: order.mostListGold});
    visit.dueDay = state.day + countIn(order.days, random);
    visit.limit = Math.max(LEAST_GOLD, Math.round(listPriceOf(config, visit.goods) * amountIn(order.limitFraction, random)));
    visit.offer = openingOfferOf(shop, visit, amountIn(order.openingFraction, random));
    giveTries(shop, visit, countIn(order.patience, random));
    rollWince(shop, visit);
    visit.words = wordsFor(config, visit, freshTemplate(people, state, order.openings, random));
    return visit;
}

function collectOrder({config, people, state, random}: Shop, visit: Visit, {kind, regular, goods, priceGold, dueDay}: ShopOrder): Visit {
    Object.assign(visit, {form: VisitForm.Collect, kind, regular, goods: goods.map(({item, count}) => goodsCountOf(item, count)), offer: priceGold, limit: priceGold, patience: ONE, startingPatience: ONE, dueDay});
    visit.words = wordsFor(config, visit, freshTemplate(people, state, people.order.collectWords, random));
    return visit;
}

function blankVisit(people: ShopPeople): Visit {
    return Object.assign(new Visit(), {regular: NO_REGULAR, manner: mannerNamed(people, PLAIN_MANNER), temper: NO_MANNER, need: NO_NEED});
}

function kindFor(shop: Shop, form: VisitForm, manner: number): number {
    const {people} = shop;
    if (form === VisitForm.Seller) return pickedKindOf(shop, kind => people.seller.kinds.includes(kind.name) ? ONE : NONE);
    return pickedKindOf(shop, kind => manner === NO_MANNER ? ONE : leaningOf(people, kind.name, people.manners[manner].name));
}

export function rollVisit(config: ShopConfig, people: ShopPeople, state: ShopState, random: Random): Visit {
    const shop: Shop = {config, people, state, random}, visit = blankVisit(people), due = dueOrderOf(state);
    if (due !== undefined && state.customersServed + ONE >= customersPerDayOf(config, state)) return collectOrder(shop, visit, due);
    const introduction = introductionsOn(people, state.day)[state.customersServed - ONE];
    const form = introduction?.form ?? pickedFormOf(shop), manner = introduction?.manner ?? NO_MANNER;
    const comesAsRegular = introduction?.kind === FirstKind.Regular || introduction === undefined && happens(people.trust.regularChance, random);
    visit.regular = comesAsRegular && form !== VisitForm.Seller && form !== VisitForm.Advice ? pickedRegularOf(shop) : NO_REGULAR;
    visit.kind = visit.regular === NO_REGULAR ? kindFor(shop, form, manner) : config.customerKinds.findIndex(({name}) => name === people.regulars[visit.regular].kind);
    switch (form) {
        case VisitForm.Seller:
            return rollSeller(shop, visit);
        case VisitForm.Advice:
            return rollAdvice(shop, visit);
        case VisitForm.Order:
            return rollOrder(shop, visit);
        default:
            return rollBuyer(shop, visit, form, manner);
    }
}

export function adviceFactorOf(config: ShopConfig, people: ShopPeople, need: Readonly<AdviceNeed>, item: number): number {
    const {name} = config.items[item];
    return need.good.includes(name) ? people.advice.goodFactor : need.fair.includes(name) ? people.advice.fairFactor : NONE;
}

export function answerAdvice(config: ShopConfig, people: ShopPeople, state: ShopState, random: Random, visit: Visit, item: number): void {
    const factor = adviceFactorOf(config, people, people.advice.needs[visit.need], item), {goodReplies, fairReplies, goodFactor, openingFraction} = people.advice;
    const shop: Shop = {config, people, state, random};
    visit.goods = [goodsCountOf(item)];
    visit.limit = limitOf(shop, visit, factor);
    visit.offer = openingOfferOf(shop, visit, amountIn(openingFraction, random));
    visit.words = wordsFor(config, visit, freshTemplate(people, state, factor === goodFactor ? goodReplies : fairReplies, random));
}

export function hasRoomFor(config: ShopConfig, state: ShopState, goods: readonly GoodsCount[]): boolean {
    return goods.every(({item, count}) => stockOf(state, item) + count <= shelfCapacityOf(config, state));
}
