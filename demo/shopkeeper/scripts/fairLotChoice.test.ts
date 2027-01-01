import {describe, expect, test} from "@jsengine/engine/testing";
import {LotRow} from "./components";
import {changedChoice, openingChoiceOf, reachOf} from "./fairLotChoice";
import {FairCrowd, FairLot, LastYearPrices, PaidRange, ShopConfig, ShopItem, ShopPeople, ShopPhase, ShopState} from "../generated/resources";

const FAIR_DAY = 11;
const POTION = 0;
const SPELLBOOK = 1;
const SHELF = [3, 5];
const MOST_SPELLBOOKS = 4;
const UP = 1;
const DOWN = -1;
const FAR_DOWN = -99;

const paid = (lowest: number, highest: number): PaidRange => Object.assign(new PaidRange(), {lowest, highest});

function shop(lot?: Partial<FairLot>): readonly [ShopConfig, ShopPeople, ShopState] {
    const config = Object.assign(new ShopConfig(), {items: [["Potion", 12], ["Spellbook", 75]].map(([name, price]) => Object.assign(new ShopItem(), {name, price}))}), people = new ShopPeople();
    Object.assign(people.fair, {firstDay: FAIR_DAY, mostListGold: 300, crowds: [Object.assign(new FairCrowd(), {looksFor: ["Spellbook"]})]});
    Object.assign(people.fair.lotPage, {priceSteps: [1, 2, 5, 10, 15], listPriceShare: 0.05, mostPriceFraction: 3});
    const lastYear = [Object.assign(new LastYearPrices(), {wanted: paid(1.1, 2.3), other: paid(0.5, 1.1)})];
    return [config, people, Object.assign(new ShopState(), {day: FAIR_DAY, phase: ShopPhase.Morning, stock: SHELF, fair: {order: [0], lastYear, lot: lot === undefined ? undefined : Object.assign(new FairLot(), lot)}})];
}

describe("the choice of a lot", () => {
    test("new goods or another number ask the middle of last year's prices, and a price the player set stays until then", () => {
        const [config, people, state] = shop({item: SPELLBOOK, count: MOST_SPELLBOOKS, lowestGold: 400}), opening = openingChoiceOf(config, people, state)!;
        expect(opening.lowestGold).toBe(400);
        expect(changedChoice(config, people, state, opening, LotRow.Count, UP)).toBe(opening);
        expect(changedChoice(config, people, state, opening, LotRow.Count, DOWN)).toEqual({item: SPELLBOOK, count: 3, lowestGold: 380});
        expect(changedChoice(config, people, state, opening, LotRow.Goods, UP)).toEqual({item: POTION, count: 3, lowestGold: 30});
    });

    test("a price moves over round numbers, from one gold up to three times the list price", () => {
        const [config, people, state] = shop(), priceAfter = (lowestGold: number, steps: number): number => changedChoice(config, people, state, {item: SPELLBOOK, count: MOST_SPELLBOOKS, lowestGold}, LotRow.Price, steps).lowestGold;
        expect([priceAfter(400, UP), priceAfter(400, DOWN), priceAfter(405, UP), priceAfter(405, DOWN)]).toEqual([405, 390, 420, 390]);
        expect([priceAfter(400, FAR_DOWN), priceAfter(1, UP), priceAfter(900, UP)]).toEqual([1, 15, 900]);
        expect(reachOf(config, people, state, {item: SPELLBOOK, count: MOST_SPELLBOOKS, lowestGold: 1}, LotRow.Price)).toEqual({lower: false, higher: true});
    });
});
