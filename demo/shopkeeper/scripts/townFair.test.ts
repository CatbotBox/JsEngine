import {Random} from "@jsengine/engine/math";
import {describe, expect, test} from "@jsengine/engine/testing";
import {customersPerDayOf} from "./shopEvents";
import {NO_SPECIAL, planSpecialDay, specialOn} from "./specialDays";
import {auctionResultOf, bidderOf, dayOutsideFair, fairCrowdOn, isFairKnown, lotOnShelfOf, rollFair, sendLotOff} from "./townFair";
import {AmountRange, CountRange, Difficulty, FairCrowd, FairLot, ShopConfig, ShopItem, ShopPeople, ShopPhase, ShopState, SpecialDay, SpecialKind} from "../generated/resources";

const SEED = 20261224;
const ROLLS = 60;
const POSSIBLE_ORDERS = 4;
const BREAD = 0;
const SWORD = 1;
const UNKNOWN_INDEX = 9;
const BREAD_PRICE = 5;
const SWORD_PRICE = 45;
const MOST_SWORDS = 6;
const FEW_SWORDS = 2;
const FULL_SHELF = 8;
const FIRST_FAIR_DAY = 11;
const LAST_FAIR_DAY = 13;
const DAY_AFTER_FAIR = 14;
const FAIR_DAYS = DAY_AFTER_FAIR - FIRST_FAIR_DAY;
const EVE = 10;
const FEWER_CUSTOMERS = 3;
const FEW_CUSTOMERS = 6;
const GOSSIP = 3;
const INSPECTOR = 1;
const COMES_AFTER = 3;
const LOWER_LIMIT = 80;
const HIGHER_LIMIT = 120;
const FEWEST_BIDS = 3;
const MOST_BIDS = 5;
const WIZARDS = "Wizards";
const LOT_IS_AWAY = true;
const LOT_ON_SHELF = false;

const range = (lowest: number, highest: number): AmountRange => Object.assign(new AmountRange(), {lowest, highest});
const crowd = (name: string, looksFor: string[], mayComeLast: boolean): FairCrowd => Object.assign(new FairCrowd(), {name, looksFor, mayComeLast});
const item = (name: string, price: number): ShopItem => Object.assign(new ShopItem(), {name, plural: `${name}s`, price});
const lotOf = (changes: Partial<FairLot>): FairLot => Object.assign(new FairLot(), changes);

function config(): ShopConfig {
    return Object.assign(new ShopConfig(), {items: [item("Bread", BREAD_PRICE), item("Sword", SWORD_PRICE)], difficulties: [Object.assign(new Difficulty(), {customersPerDay: FEW_CUSTOMERS})]});
}

function people(): ShopPeople {
    const found = new ShopPeople(), special = (kind: SpecialKind, comesAfter: number): SpecialDay => Object.assign(new SpecialDay(), {kind, comesAfter});
    Object.assign(found.fair, {
        firstDay: FIRST_FAIR_DAY, crowds: [crowd("Farmers", ["Bread"], true), crowd("Soldiers", ["Sword"], true), crowd(WIZARDS, [], false)], mostListGold: 300, fewerCustomers: FEWER_CUSTOMERS,
        wantedFraction: range(1.1, 2.3), otherFraction: range(0.5, 1.1), lastYearErrorFraction: 0.08, loneBidderChance: 0.5, bids: Object.assign(new CountRange(), {fewest: FEWEST_BIDS, most: MOST_BIDS}), openingBidFraction: 0.4,
    });
    found.specials.days = [special(SpecialKind.Rival, 0), special(SpecialKind.Inspector, COMES_AFTER)];
    return found;
}

function shopOn(day: number, changes: Partial<ShopState> = {}): ShopState {
    const state = Object.assign(new ShopState(), {day, phase: ShopPhase.Morning, event: NO_SPECIAL, stock: [FULL_SHELF, FULL_SHELF], ...changes});
    Object.assign(state.special, {today: NO_SPECIAL, next: NO_SPECIAL});
    return state;
}

describe("the town fair", () => {
    test("every crowd comes on one day, in an order that varies, and the wizards never last", () => {
        const random = new Random(SEED), state = shopOn(EVE), fair = people(), orders = new Set<string>();
        for (let roll = 0; roll < ROLLS; roll++) {
            rollFair(fair, state, random);
            orders.add(state.fair.order.join());
            expect([...state.fair.order].sort()).toEqual([0, 1, 2]);
            expect(fairCrowdOn(fair, state, LAST_FAIR_DAY)?.name === WIZARDS).toBe(false);
        }
        expect(orders.size).toBe(POSSIBLE_ORDERS);
        expect(fairCrowdOn(fair, state, EVE)).toBe(undefined);
        expect(fairCrowdOn(fair, state, DAY_AFTER_FAIR)).toBe(undefined);
    });

    test("a planned special day moves behind the fair, and an inspector still comes back when promised", () => {
        const random = new Random(SEED), fair = people(), state = shopOn(EVE);
        for (const [planned, kept] of [[EVE, EVE], [FIRST_FAIR_DAY, DAY_AFTER_FAIR], [LAST_FAIR_DAY, DAY_AFTER_FAIR], [DAY_AFTER_FAIR, DAY_AFTER_FAIR]] as const) {
            planSpecialDay(fair, state, planned, random);
            expect(state.special.nextDay).toBe(kept);
            expect(dayOutsideFair(fair, planned)).toBe(kept);
        }
        state.special.inspectorBackDay = FIRST_FAIR_DAY;
        expect(specialOn(fair, state, FIRST_FAIR_DAY)).toBe(INSPECTOR);
    });

    test("fewer customers come, but enough for the inspector to be the one he said", () => {
        const fair = people(), shop = config(), state = shopOn(FIRST_FAIR_DAY);
        expect(customersPerDayOf(shop, fair, state)).toBe(FEW_CUSTOMERS - FEWER_CUSTOMERS);
        state.gossipCustomers = GOSSIP;
        expect(customersPerDayOf(shop, fair, state)).toBe(1);
        state.special.today = INSPECTOR;
        expect(customersPerDayOf(shop, fair, state)).toBe(COMES_AFTER + 1);
    });

    test("a lot goes to the higher limit for the lower one, or for the lowest price, and a lone bidder never pays more than that", () => {
        const limits = [HIGHER_LIMIT, LOWER_LIMIT];
        expect(auctionResultOf(lotOf({limits, lowestGold: 1}))).toEqual({sold: true, gold: LOWER_LIMIT});
        expect(auctionResultOf(lotOf({limits, lowestGold: LOWER_LIMIT + 1}))).toEqual({sold: true, gold: LOWER_LIMIT + 1});
        expect(auctionResultOf(lotOf({limits, lowestGold: HIGHER_LIMIT}))).toEqual({sold: true, gold: HIGHER_LIMIT});
        expect(auctionResultOf(lotOf({limits, lowestGold: HIGHER_LIMIT + 1}))).toEqual({sold: false, gold: HIGHER_LIMIT});
        expect(auctionResultOf(lotOf({limits: [HIGHER_LIMIT], lowestGold: LOWER_LIMIT}))).toEqual({sold: true, gold: LOWER_LIMIT});
        expect(auctionResultOf(lotOf({limits: [HIGHER_LIMIT], lowestGold: HIGHER_LIMIT + 1}))).toEqual({sold: false, gold: HIGHER_LIMIT});
    });

    test("two bidders take turns, and a lone one answers the crier once", () => {
        const fair = people(), bids = [LOWER_LIMIT, LOWER_LIMIT + 1, HIGHER_LIMIT], wizards = Object.assign(crowd(WIZARDS, [], false), {bidders: ["Quill", "Umbra"]}), callers = (limits: number[]): string[] => bids.map((_, bid) => bidderOf(fair, wizards, lotOf({limits, bids}), bid));
        fair.fair.auction.crier = "Crier";
        expect(callers([LOWER_LIMIT, HIGHER_LIMIT])).toEqual(["Quill", "Umbra", "Quill"]);
        expect(callers([HIGHER_LIMIT])).toEqual(["Crier", "Crier", "Quill"]);
    });

    test("the bids of any lot rise to the final or highest one", () => {
        const random = new Random(SEED), fair = people(), shop = config();
        for (let roll = 0; roll < ROLLS; roll++) {
            const state = shopOn(FIRST_FAIR_DAY + roll % FAIR_DAYS);
            rollFair(fair, state, random);
            state.fair.lot = lotOf({item: roll % shop.items.length, count: 1, lowestGold: 1 + roll});
            sendLotOff(shop, fair, state, random);
            const lot = state.fair.lot, {bids} = lot;
            expect(bids.length >= FEWEST_BIDS && bids.length <= MOST_BIDS && bids[0] >= 1 && bids.every((gold, bid) => bid === 0 || gold > bids[bid - 1])).toBe(true);
            expect(bids[bids.length - 1]).toBe(auctionResultOf(lot).gold);
            expect(state.stock[lot.item]).toBe(FULL_SHELF - 1);
        }
    });

    test("a lot that no longer fits the shelf shrinks or is dropped", () => {
        const random = new Random(SEED), fair = people(), shop = config(), state = shopOn(FIRST_FAIR_DAY);
        rollFair(fair, state, random);
        state.fair.lot = lotOf({item: SWORD, count: FULL_SHELF, lowestGold: 1});
        expect(lotOnShelfOf(shop, fair, state)?.count).toBe(MOST_SWORDS);
        state.stock = [FULL_SHELF, FEW_SWORDS];
        expect(lotOnShelfOf(shop, fair, state)?.count).toBe(FEW_SWORDS);
        state.stock = [FULL_SHELF, 0];
        sendLotOff(shop, fair, state, random);
        expect(state.fair.lot).toBe(undefined);
        expect(state.stock).toEqual([FULL_SHELF, 0]);
    });

    test("a saved fair names only known crowds and items, and a lot that left has its bids", () => {
        const random = new Random(SEED), fair = people(), shop = config(), state = shopOn(FIRST_FAIR_DAY);
        rollFair(fair, state, random);
        const {order, lastYear} = state.fair, chosen = lotOf({item: SWORD, count: 1, lowestGold: 1});
        const isKnown = (lotIsAway: boolean, changes: Partial<ShopState["fair"]>): boolean => isFairKnown(shop, fair, state.day, lotIsAway, {order, lastYear, lot: chosen, ...changes});
        expect(isKnown(LOT_ON_SHELF, {})).toBe(true);
        expect(isKnown(LOT_IS_AWAY, {})).toBe(false);
        expect(isKnown(LOT_IS_AWAY, {lot: {...chosen, limits: [LOWER_LIMIT, HIGHER_LIMIT], bids: [LOWER_LIMIT]}})).toBe(true);
        expect(isKnown(LOT_ON_SHELF, {lot: {...chosen, item: UNKNOWN_INDEX}})).toBe(false);
        expect(isKnown(LOT_ON_SHELF, {order: [0, 1, UNKNOWN_INDEX]})).toBe(false);
        expect(isKnown(LOT_ON_SHELF, {order: [], lastYear: [], lot: undefined})).toBe(true);
    });
});
