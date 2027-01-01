import type {Random} from "@jsengine/engine/math";
import {formatHudText} from "@jsengine/engine/ui";
import {PEOPLE_FILE} from "./configFile";
import {goodsCountOf, goodsTally, listPriceOf, requireItemNamed, stockChangedBy, stockOf, wantedList} from "./goods";
import {amountIn, countIn, happens, pickedOf} from "./picking";
import {FairLot, LastYearPrices, PaidRange, ShopPhase} from "../generated/resources";
import type {FairCrowd, FairNotes, GoodsCount, ShopConfig, ShopPeople, ShopState} from "../generated/resources";

const NONE = 0;
const ONE = 1;
const FULL_PRICE = 1;
const LEAST_GOLD = 1;
const TAKEN = -1;

const MOST_BIDDERS = 2;

export interface GoldRange {
    readonly lowest: number;
    readonly highest: number;
}

export interface AuctionResult {
    readonly sold: boolean;
    readonly gold: number;
}

export function isFairDay({fair}: ShopPeople, day: number): boolean {
    return day >= fair.firstDay && day < fair.firstDay + fair.crowds.length;
}

export function isFairEve({fair}: ShopPeople, day: number): boolean {
    return day === fair.firstDay - ONE;
}

export function dayOutsideFair(people: ShopPeople, day: number): number {
    return isFairDay(people, day) ? people.fair.firstDay + people.fair.crowds.length : day;
}

export function fairCrowdOn(people: ShopPeople, {fair}: ShopState, day: number): FairCrowd | undefined {
    return people.fair.crowds[fair.order[day - people.fair.firstDay]];
}

export function crowdLooksFor(config: ShopConfig, {looksFor}: FairCrowd, item: number): boolean {
    return looksFor.includes(config.items[item].name);
}

export function crowdLineOf(config: ShopConfig, {fair}: ShopPeople, {name, looksFor}: FairCrowd): string {
    return formatHudText(fair.crowdLine, {crowd: name, goods: wantedList(config, looksFor)});
}

export function bidderOf({fair}: ShopPeople, {bidders}: FairCrowd, {limits, bids}: Readonly<FairLot>, bid: number): string {
    return limits.length === ONE && bid < bids.length - ONE ? fair.auction.crier : bidders[bid % limits.length];
}

function shuffled<T>(choices: readonly T[], random: Random): T[] {
    const left = [...choices];
    return choices.map(() => left.splice(random.indexBelow(left.length), ONE)[NONE]);
}

function rolledOrderOf({fair: {crowds}}: ShopPeople, random: Random): number[] {
    const all = crowds.map((_, crowd) => crowd), last = pickedOf(all.filter(crowd => crowds[crowd].mayComeLast), random);
    return [...shuffled(all.filter(crowd => crowd !== last), random), last];
}

function rememberedRangeOf({lowest, highest}: GoldRange, errorFraction: number, random: Random): PaidRange {
    const rolledFactor = (): number => FULL_PRICE + random.between(-errorFraction, errorFraction);
    return Object.assign(new PaidRange(), {lowest: lowest * rolledFactor(), highest: highest * rolledFactor()});
}

export function rollFair(people: ShopPeople, state: ShopState, random: Random): void {
    const {crowds, wantedFraction, otherFraction, lastYearErrorFraction} = people.fair, order = rolledOrderOf(people, random);
    const lastYear = crowds.map(() => Object.assign(new LastYearPrices(), {wanted: rememberedRangeOf(wantedFraction, lastYearErrorFraction, random), other: rememberedRangeOf(otherFraction, lastYearErrorFraction, random)}));
    state.fair = {order, lastYear, lot: undefined};
}

export function lastYearGoldOf(config: ShopConfig, people: ShopPeople, {fair}: ShopState, day: number, goods: Readonly<GoodsCount>): GoldRange | undefined {
    const crowd = fair.order[day - people.fair.firstDay], prices = fair.lastYear[crowd];
    if (prices === undefined) return undefined;
    const {lowest, highest} = crowdLooksFor(config, people.fair.crowds[crowd], goods.item) ? prices.wanted : prices.other, listGold = listPriceOf(config, [goods]);
    return {lowest: Math.round(listGold * lowest), highest: Math.round(listGold * highest)};
}

export function mostInLotOf(config: ShopConfig, people: ShopPeople, item: number, units: number): number {
    return Math.min(units, Math.max(ONE, Math.floor(people.fair.mostListGold / config.items[item].price)));
}

export function sendsToFair(people: ShopPeople, state: ShopState): boolean {
    return state.phase === ShopPhase.Morning && fairCrowdOn(people, state, state.day) !== undefined;
}

export function largestLotsOf(config: ShopConfig, people: ShopPeople, state: ShopState): GoodsCount[] {
    if (!sendsToFair(people, state)) return [];
    return config.items.flatMap((_, item) => stockOf(state, item) === NONE ? [] : [goodsCountOf(item, mostInLotOf(config, people, item, stockOf(state, item)))]);
}

export function lotOnShelfOf(config: ShopConfig, people: ShopPeople, state: ShopState): FairLot | undefined {
    const {lot} = state.fair, most = largestLotsOf(config, people, state).find(({item}) => item === lot?.item);
    if (lot === undefined || most === undefined) return undefined;
    return lot.count <= most.count ? lot : {...lot, count: most.count};
}

function risingBidsTo(lastGold: number, {bids, openingBidFraction}: ShopPeople["fair"], random: Random): number[] {
    const count = Math.min(lastGold, countIn(bids, random));
    const rising = Array.from({length: count - ONE}, () => Math.round(lastGold * random.between(openingBidFraction, FULL_PRICE))).sort((left, right) => left - right);
    rising.push(lastGold);
    for (let bid = count - ONE - ONE; bid >= NONE; bid--) rising[bid] = Math.max(bid + LEAST_GOLD, Math.min(rising[bid], rising[bid + ONE] - LEAST_GOLD));
    return rising;
}

export function auctionResultOf({limits, lowestGold}: Readonly<FairLot>): AuctionResult {
    const [highest, second = LEAST_GOLD] = [...limits].sort((left, right) => right - left);
    return highest >= lowestGold ? {sold: true, gold: Math.max(lowestGold, second)} : {sold: false, gold: highest};
}

export function sendLotOff(config: ShopConfig, people: ShopPeople, state: ShopState, random: Random): void {
    const chosen = lotOnShelfOf(config, people, state), crowd = fairCrowdOn(people, state, state.day);
    if (chosen === undefined || crowd === undefined) {
        clearLot(state);
        return;
    }
    const range = crowdLooksFor(config, crowd, chosen.item) ? people.fair.wantedFraction : people.fair.otherFraction, listGold = listPriceOf(config, [chosen]), bidders = happens(people.fair.loneBidderChance, random) ? ONE : MOST_BIDDERS;
    const lot = {...chosen, limits: Array.from({length: bidders}, () => Math.max(LEAST_GOLD, Math.round(listGold * amountIn(range, random))))};
    lot.bids = risingBidsTo(auctionResultOf(lot).gold, people.fair, random);
    state.stock = stockChangedBy(state.stock, [lot], TAKEN);
    state.fair = {...state.fair, lot};
}

export function clearLot(state: ShopState): void {
    if (state.fair.lot !== undefined) state.fair = {...state.fair, lot: undefined};
}

export function fairResultLineOf(config: ShopConfig, {fair}: ShopPeople, lot: Readonly<FairLot>): string {
    const {sold, gold} = auctionResultOf(lot);
    return formatHudText(sold ? fair.sold : fair.cameBack, {goods: goodsTally(config, [lot]), gold});
}

export function isFairKnown(config: ShopConfig, people: ShopPeople, day: number, lotIsAway: boolean, {order, lastYear, lot}: Readonly<FairNotes>): boolean {
    const {crowds, firstDay} = people.fair;
    if (order.length === NONE) return lastYear.length === NONE && lot === undefined;
    if (order.length !== crowds.length || lastYear.length !== crowds.length || crowds.some((_, crowd) => !order.includes(crowd))) return false;
    if (lot === undefined) return true;
    const offered = lot.limits.length >= ONE && lot.limits.length <= MOST_BIDDERS && lot.bids.length !== NONE;
    return order[day - firstDay] !== undefined && lot.item < config.items.length && lot.count >= ONE && lot.lowestGold >= LEAST_GOLD && offered === lotIsAway;
}

export function requireValidFair(config: ShopConfig, people: ShopPeople): void {
    const {crowds, bids} = people.fair;
    if (!crowds.some(({mayComeLast}) => mayComeLast)) throw new Error(`${PEOPLE_FILE}: fair.crowds needs a crowd that may come last`);
    for (const {name, looksFor, bidders} of crowds) {
        for (const item of looksFor) requireItemNamed(config, item, `${PEOPLE_FILE}: the fair's crowd "${name}"`);
        if (bidders.length < MOST_BIDDERS) throw new Error(`${PEOPLE_FILE}: the fair's crowd "${name}" needs ${MOST_BIDDERS} bidders`);
    }
    if (bids.fewest < ONE) throw new Error(`${PEOPLE_FILE}: fair.bids needs at least one bid`);
}
