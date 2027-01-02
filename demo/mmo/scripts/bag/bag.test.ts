import {ItemContainer, ItemKind, ItemKinds, ItemStack, WornItems} from "@jsengine/engine/items";
import {describe, expect, test} from "@jsengine/engine/testing";
import {canCarry} from "../belongings/carrying";
import {WornPlace} from "../crafting/tools";
import {nextChoice, ScreenStep, wornPlaceFor} from "./bagChoice";

const PLACES = 12;
const KINDS = Object.assign(new ItemKinds(), {
    kinds: [{id: "scrap", mostInPlace: 10, weight: 1}, {id: "boots", uses: 5, weight: 2, tags: ["shoes"]}].map(fields => Object.assign(new ItemKind(), fields)),
});

function stack(kind: string, count: number): ItemStack {
    return Object.assign(new ItemStack(), {kind, count});
}

describe("the bag screen", () => {
    test("steps through the places and stays inside", () => {
        const from = (place: number, ...steps: ScreenStep[]) => steps.reduce((choice, step) => nextChoice(choice, step, PLACES), {isWorn: false, place});
        expect([from(0, ScreenStep.Left), from(5, ScreenStep.Right), from(2, ScreenStep.Down), from(9, ScreenStep.Down), from(11, ScreenStep.Right)].map(({place}) => place)).toEqual([0, 5, 8, 9, 11]);
    });

    test("goes up to what is worn, and back down below it", () => {
        const top = nextChoice({isWorn: false, place: 4}, ScreenStep.Up, PLACES);
        expect(top).toEqual({isWorn: true, place: 2});
        expect([nextChoice(top, ScreenStep.Right, PLACES), nextChoice(top, ScreenStep.Up, PLACES), nextChoice(top, ScreenStep.Down, PLACES)]).toEqual([top, top, {isWorn: false, place: 4}]);
    });

    test("knows where a thing is worn, and that scrap isn't", () => {
        const belongings = {bag: new ItemContainer(), worn: Object.assign(new WornItems(), {named: Object.values(WornPlace).map(name => ({name, accepts: [name]}))})};
        expect([wornPlaceFor(belongings, KINDS, stack("boots", 1)), wornPlaceFor(belongings, KINDS, stack("scrap", 4)), wornPlaceFor(belongings, KINDS, stack("", 0))]).toEqual([2, undefined, undefined]);
    });
});

test("a bag carries more while there is a place and weight left", () => {
    const bag = Object.assign(new ItemContainer(), {size: 2, mostWeight: 15, places: [stack("scrap", 8), stack("boots", 1)]});
    expect([canCarry(bag, KINDS, "scrap", 2), canCarry(bag, KINDS, "scrap", 3), canCarry(bag, KINDS, "boots", 1)]).toEqual([true, false, false]);
    const heavy = Object.assign(new ItemContainer(), {size: 9, mostWeight: 9, places: [stack("scrap", 8)]});
    expect([canCarry(heavy, KINDS, "scrap", 1), canCarry(heavy, KINDS, "scrap", 2)]).toEqual([true, false]);
});
