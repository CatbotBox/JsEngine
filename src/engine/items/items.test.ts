import {describe, expect, test} from "../testing/harness";
import {App} from "../core";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {openSavedWorld, MemorySavedWorldStore, SavedWorld, savedWorldFormat, SavedWorldPlace, savedWorldReady} from "../savedWorlds";
import {Dice} from "../testing/dice";
import {itemKindsForTests} from "../testing/itemKindsForTests";
import {ItemContainer, WornItems} from "./itemContainer";
import {itemAbilities, itemNumberSum, weightOf} from "./wornItems";
import {itemPhrase, mostInPlace} from "./itemKinds";
import type {ItemRefusal} from "./itemRefusal";
import {alarmOf} from "./itemSystems";
import {Items} from "./items";
import {ItemStack} from "./itemStack";
import {ITEM_COLLECTIONS, MemoryItemStore, SavedItemStore} from "./itemStore";

const KINDS = itemKindsForTests();
const SEEDS = [1, 2, 3, 4, 5, 6];
const STEPS = 3000;
const REFUSED: ItemRefusal = {reason: "notAllowed", text: "no"};

function container(size: number = 4, accepts: string[] = []): ItemContainer {
    return Object.assign(new ItemContainer(), {size, accepts});
}

function itemsWith(...containers: readonly ItemContainer[]): Items {
    const items = new Items(() => KINDS);
    containers.forEach((each, index) => items.open(each, `c${index}`));
    return items;
}

function contentOf({places}: ItemContainer): string {
    return places.map(({kind, count, usesLeft, maker}) => count === 0 ? "-" : `${count} ${kind}${usesLeft > 0 ? `/${usesLeft}` : ""}${maker === "" ? "" : `#${maker}`}`).join(", ");
}

function started(kind: string, count: number): ItemStack {
    return Object.assign(new ItemStack(), {kind, count});
}

describe("items in containers", () => {
    test("are made into stacks, moved, split and joined, and each step that can't be done changes nothing and says why", () => {
        const bag = container(3), chest = container(2, ["goods"]), items = itemsWith(bag, chest);
        expect(items.make(bag, {kind: "scrap", count: 25})).toBe(undefined);
        expect(items.make(bag, {kind: "pick", count: 1})).toBe(undefined);
        expect(contentOf(bag)).toBe("20 scrap, 5 scrap, 1 pick/3");
        const refusals = [
            items.make(bag, {kind: "pipe", count: 1}), items.move({from: bag, place: 2, to: chest}), items.move({from: bag, place: 1, to: chest, count: 6}), items.move({from: chest, place: 0, to: bag}),
            items.move({from: bag, place: 0, to: chest, toPlace: 7}), items.useUp(bag, {kind: "scrap", count: 26}), items.move({from: bag, place: 1, to: bag, toPlace: 2, count: 1}),
        ];
        expect(refusals.map(refusal => refusal?.text)).toEqual(["There is no room for a pipe.", "A pick can't go in there.", "There aren't that many there any more.", "That isn't there any more.", "There is no room for 20 pieces of scrap.", "You don't have 26 pieces of scrap.", "There is no room for a piece of scrap."]);
        expect([contentOf(bag), contentOf(chest)]).toEqual(["20 scrap, 5 scrap, 1 pick/3", "-, -"]);
        expect([items.move({from: bag, place: 0, to: chest, count: 8}), items.move({from: bag, place: 1, to: chest, toPlace: 0, count: 5})]).toEqual([undefined, undefined]);
        expect([contentOf(bag), contentOf(chest)]).toEqual(["12 scrap, -, 1 pick/3", "13 scrap, -"]);
        items.move({from: bag, place: 0, to: bag, toPlace: 1, count: 2});
        items.move({from: bag, place: 1, to: bag, toPlace: 2});
        expect(contentOf(bag)).toBe("10 scrap, 1 pick/3, 2 scrap");
        items.move({from: bag, place: 2, to: bag, toPlace: 0});
        expect(contentOf(bag)).toBe("12 scrap, 1 pick/3, -");
        expect(items.move({from: chest, place: 0, to: bag, toPlace: 1})?.reason).toBe("doesNotFit");
        expect([items.madeAndUsed("scrap"), items.differences()]).toEqual([{made: 25, used: 0}, []]);
    });

    test("a repaired tool has all its uses again and stays the same thing, and what doesn't wear is left alone", () => {
        const bag = container(3), items = itemsWith(bag);
        items.make(bag, {kind: "pick", count: 1, maker: "Mia"});
        items.make(bag, {kind: "scrap", count: 2});
        items.wear(bag, 0, 2);
        const {id} = bag.at(0);
        expect([items.repair(bag, 0), items.repair(bag, 1), items.repair(bag, 2)?.reason]).toEqual([undefined, undefined, "notHere"]);
        expect([contentOf(bag), bag.at(0).id === id, items.differences()]).toEqual(["1 pick/3#Mia, 2 scrap, -", true, []]);
    });

    test("wear, break and are used up, and only the same ones join", () => {
        const bag = container(3), items = itemsWith(bag);
        items.make(bag, {kind: "pick", count: 1});
        items.make(bag, {kind: "pipe", count: 2, maker: "Mia"});
        items.make(bag, {kind: "pipe", count: 1, maker: "Mia"});
        items.wear(bag, 0);
        expect(contentOf(bag)).toBe("1 pick/2, 3 pipe#Mia, -");
        items.make(bag, {kind: "pipe", count: 1});
        items.wear(bag, 1);
        items.wear(bag, 0, 2);
        expect([contentOf(bag), items.madeAndUsed("pick"), items.wear(bag, 0)?.reason]).toEqual(["-, 3 pipe#Mia, 1 pipe", {made: 1, used: 1}, "notHere"]);
        expect([items.useUp(bag, {kind: "pipe", count: 3}), contentOf(bag), items.useUpAt(bag, 1, 2)?.reason, items.useUpAt(bag, 1)]).toEqual([undefined, "-, 1 pipe#Mia, -", "notEnough", undefined]);
        expect([bag.isEmpty, items.differences()]).toEqual([true, []]);
    });

    test("several steps happen together or not at all, also when a mistake in the game ends them", () => {
        const bag = container(3), chest = container(1), items = itemsWith(bag, chest);
        items.make(bag, {kind: "scrap", count: 10});
        const craft = (scrap: number, pipes: number) => items.together(() => items.useUp(bag, {kind: "scrap", count: scrap}) ?? items.make(chest, {kind: "pipe", count: pipes}));
        expect([craft(11, 1)?.reason, craft(4, 6)?.reason, contentOf(bag), items.madeAndUsed("pipe")]).toEqual(["notEnough", "noRoom", "10 scrap, -, -", {made: 0, used: 0}]);
        expect([craft(4, 2), contentOf(bag), contentOf(chest)]).toEqual([undefined, "6 scrap, -, -", "2 pipe"]);
        expect(() => items.together(() => {
            items.useUp(bag, {kind: "scrap", count: 6});
            items.together(() => items.make(bag, {kind: "gem", count: 2}));
            throw new Error("a mistake");
        })).toThrow("a mistake");
        expect(items.together(() => {
            expect(items.together(() => items.useUp(bag, {kind: "scrap", count: 1}) ?? REFUSED)).toBe(REFUSED);
            return items.move({from: chest, place: 0, to: bag}) ?? items.move({from: bag, place: 0, to: chest});
        })).toBe(undefined);
        expect([contentOf(bag), contentOf(chest), items.madeAndUsed("gem"), items.differences()]).toEqual(["-, 2 pipe, -", "6 scrap", {made: 0, used: 0}, []]);
        for (const act of [() => items.close(bag), () => items.discard(bag), () => items.open(container(), "new")]) expect(() => items.together(() => act() as undefined)).toThrow("in the middle of a step");
        expect(() => items.together((async () => undefined) as never)).toThrow("can't be async");
    });

    test("stay out of reach of code that changes a container by itself, and the check names it", () => {
        const bag = container(2), chest = container(2), items = itemsWith(bag, chest);
        items.make(bag, {kind: "gem", count: 1});
        expect(() => bag.places.push(started("gem", 1))).toThrow();
        expect([bag.places, bag.places[0]].every(Object.isFrozen)).toBe(true);
        expect(alarmOf(items)).toBe("");
        chest.places = [...bag.places];
        expect([items.differences(), items.changedFromOutside()]).toEqual([[{kind: "gem", tier: 1, expected: 1, found: 2}], ["c1"]]);
        expect(alarmOf(items)).toBe("THE ITEMS DON'T ADD UP: 2 gem of tier 1 exist instead of 1. These containers were changed without Items: c1. What was made minus what was used must be what exists; otherwise items were copied or lost.");
        expect(() => items.move({from: container(), place: 0, to: bag})).toThrow("is not open");
        expect(() => items.make(bag, {kind: "sword", count: 1})).toThrow("There is no item kind \"sword\"");
        for (const count of [0, -1, 1.5, Number.NaN]) expect(() => items.make(bag, {kind: "gem", count})).toThrow("can't be made");
        for (const count of [0, -1, 0.5, Number.NaN, Number.POSITIVE_INFINITY]) expect(items.move({from: bag, place: 0, to: bag, toPlace: 1, count})?.reason).toBe("fewerThere");
    });

    test("are worn in places with names, each for what fits, and say what they give", () => {
        const bag = container(3), worn = Object.assign(new WornItems(), {named: [{name: "head", accepts: ["head"]}, {name: "hand", accepts: ["tool"]}]}), items = itemsWith(bag, worn);
        items.make(bag, {kind: "helmet", count: 1, quality: 2});
        items.make(bag, {kind: "pick", count: 1});
        expect([items.move({from: bag, place: 0, to: worn, toPlace: worn.placeNamed("hand")})?.reason, items.move({from: bag, place: 1, to: worn}), items.move({from: bag, place: 0, to: worn})]).toEqual(["doesNotFit", undefined, undefined]);
        expect([contentOf(worn), worn.at(0).quality, itemNumberSum(worn, KINDS, "armour"), itemAbilities(worn, KINDS)]).toEqual(["1 helmet/9, 1 pick/3", 2, 6, ["bull rush"]]);
        items.make(bag, {kind: "helmet", count: 1});
        items.make(bag, {kind: "scrap", count: 1});
        expect([items.move({from: bag, place: 1, to: worn, toPlace: 0})?.reason, items.move({from: worn, place: 0, to: bag, toPlace: 1})?.reason, items.move({from: worn, place: 0, to: worn, toPlace: 1})?.reason]).toEqual(["doesNotFit", "doesNotFit", "doesNotFit"]);
        expect(items.move({from: bag, place: 0, to: worn, toPlace: 0})).toBe(undefined);
        expect([bag.at(0).quality, worn.at(0).quality, items.differences()]).toEqual([2, 0, []]);
    });

    test("of different quality don't join", () => {
        const bag = container(3), items = itemsWith(bag);
        for (const quality of [0, 1, 1]) items.make(bag, {kind: "pipe", count: 1, quality});
        expect([contentOf(bag), items.move({from: bag, place: 0, to: bag, toPlace: 1}), bag.places.map(({quality, count}) => [quality, count])]).toEqual(["1 pipe, 2 pipe, -", undefined, [[1, 2], [0, 1], [0, 0]]]);
    });

    test("of a tier are counted for that tier, and a single thing has an id of its own that can't exist twice", () => {
        const bag = container(6), chest = container(6), items = itemsWith(bag, chest);
        items.make(bag, {kind: "ore", count: 5, tier: 4});
        items.make(bag, {kind: "ore", count: 5});
        items.make(bag, {kind: "pick", count: 2, tier: 3, maker: "Tom"});
        expect(bag.places.map(({kind, tier, count}) => `${count} ${kind} ${tier}`).slice(0, 4)).toEqual(["5 ore 4", "5 ore 1", "1 pick 3", "1 pick 3"]);
        expect([items.useUp(bag, {kind: "ore", count: 6, tier: 4})?.reason, items.useUp(bag, {kind: "ore", count: 2, tier: 4}), items.madeAndUsed("ore", 4), items.madeAndUsed("ore")]).toEqual(["notEnough", undefined, {made: 5, used: 2}, {made: 5, used: 0}]);
        const [, , first, second] = bag.places;
        expect([/^[0-9a-hjkmnp-tv-z]{16}$/.test(first.id), first.id === second.id, bag.at(0).id, first.maker]).toEqual([true, false, "", "Tom"]);
        chest.places = [first];
        bag.places = bag.places.filter(stack => stack !== second);
        expect([items.differences(), items.copiedIds(), alarmOf(items).includes(`exist more than once: ${first.id}.`)]).toEqual([[], [first.id], true]);
    });

    test("weigh something in a container with a limit", () => {
        const bag = Object.assign(container(4), {mostWeight: 3}), chest = container(4), items = itemsWith(bag, chest);
        expect([items.make(bag, {kind: "ore", count: 30}), items.make(bag, {kind: "ore", count: 1})?.text, items.make(bag, {kind: "scrap", count: 20})]).toEqual([undefined, "A lump of ore would be too heavy.", undefined]);
        items.make(chest, {kind: "helmet", count: 1});
        expect([items.move({from: chest, place: 0, to: bag})?.reason, items.move({from: chest, place: 0, to: bag, toPlace: 0}), Math.round(weightOf(bag, KINDS) * 10)]).toEqual(["tooHeavy", undefined, 25]);
        const light = Object.assign(container(1), {mostWeight: 1});
        items.open(light, "light");
        items.make(light, {kind: "ore", count: 1});
        expect([items.move({from: light, place: 0, to: bag, toPlace: 0}), contentOf(light)]).toEqual([{reason: "tooHeavy", text: "A helmet would be too heavy."}, "1 ore"]);
        expect([items.move({from: chest, place: 0, to: bag, count: 6})?.reason, items.move({from: chest, place: 0, to: bag, count: 5}), items.differences()]).toEqual(["tooHeavy", undefined, []]);
    });

    test("are described in words", () => {
        expect([itemPhrase(KINDS, "scrap", 1), itemPhrase(KINDS, "scrap", 3), itemPhrase(KINDS, "gone", 2)]).toEqual(["a piece of scrap", "3 pieces of scrap", "2 gone"]);
    });
});

describe("containers that come and go", () => {
    test("begin with what the prefab holds once, and keep what they have while they are closed", () => {
        const store = new MemoryItemStore(), items = new Items(() => KINDS, store), fresh = (size = 3) => Object.assign(container(size), {places: [started("pick", 1), started("scrap", 30)]}), bag = fresh();
        items.open(bag, "bag");
        expect([contentOf(bag), items.madeAndUsed("scrap")]).toEqual(["1 pick/3, 20 scrap, 10 scrap", {made: 30, used: 0}]);
        items.useUp(bag, {kind: "scrap", count: 12});
        items.close(bag);
        expect([contentOf(bag), items.isOpen(bag), items.closedKeys, items.differences()]).toEqual(["", false, ["bag"], []]);
        const again = fresh(2);
        items.open(again, "bag");
        expect([contentOf(again), items.madeAndUsed("pick")]).toEqual(["1 pick/3, 18 scrap", {made: 1, used: 0}]);
        const twice = fresh();
        items.open(twice, "bag");
        expect([contentOf(again), contentOf(twice), items.openKeys, items.differences()]).toEqual(["", "1 pick/3, 18 scrap, -", ["bag"], []]);
        items.close(twice);
        items.discardClosed("bag");
        expect([items.closedKeys, items.madeAndUsed("scrap"), items.differences()]).toEqual([[], {made: 30, used: 30}, []]);
    });

    test("leave nothing in the store until something was put in, and are remembered as emptied after that", () => {
        const store = new MemoryItemStore(), items = new Items(() => KINDS, store), bag = container(2);
        items.open(bag, "bag");
        items.close(bag);
        expect(store.keys()).toEqual([]);
        items.open(bag, "bag");
        items.make(bag, {kind: "gem", count: 1});
        items.useUp(bag, {kind: "gem"});
        items.close(bag);
        expect([store.keys(), store.get("bag"), items.differences()]).toEqual([["bag"], [], []]);
    });

    test("keep places beyond a smaller size until they are emptied", () => {
        const items = itemsWith(), large = container(3), small = container(1);
        items.open(large, "bag");
        items.make(large, {kind: "gem", count: 3});
        items.close(large);
        items.open(small, "bag");
        expect([contentOf(small), items.make(small, {kind: "gem", count: 1})?.reason, items.move({from: small, place: 0, to: small, toPlace: 2})?.reason]).toEqual(["1 gem, 1 gem, 1 gem", "noRoom", "noRoom"]);
        items.useUpAt(small, 0);
        items.move({from: small, place: 2, to: small, toPlace: 0});
        expect([contentOf(small), items.differences()]).toEqual(["1 gem, 1 gem, -", []]);
    });
});

describe("items in a saved world", () => {
    async function savedItems(store: MemorySavedWorldStore) {
        const world = new App({platform: new MemoryPlatform()}).createWorld();
        world.resources.insert(new SavedWorldPlace(store));
        openSavedWorld(world, savedWorldFormat({game: "items", collections: ITEM_COLLECTIONS}));
        const saved = (await savedWorldReady(world))!;
        return {world, saved, items: new Items(() => KINDS, new SavedItemStore(saved))};
    }

    test("are there after a restart with their counts, and a copied record is found at once", async () => {
        const store = new MemorySavedWorldStore(), {world, saved, items} = await savedItems(store), bag = container(), chest = container();
        items.open(bag, "bag/1");
        items.open(chest, "chest/1");
        items.make(bag, {kind: "pick", count: 1, maker: "first"});
        items.make(bag, {kind: "scrap", count: 7});
        items.wear(bag, 0);
        items.move({from: bag, place: 1, to: chest, count: 3});
        await saved.saveNow();
        world.stop();
        const next = await savedItems(store), again = container();
        expect([next.items.closedKeys, next.items.differences(), next.items.madeAndUsed("scrap")]).toEqual([["bag/1", "chest/1"], [], {made: 7, used: 0}]);
        next.items.open(again, "bag/1");
        expect(contentOf(again)).toBe("1 pick/2#first, 4 scrap, -, -");
        next.items.close(again);
        next.saved.set(ITEM_COLLECTIONS[0], "bag/2", next.saved.get(ITEM_COLLECTIONS[0], "bag/1")!);
        await next.saved.saveNow();
        next.world.stop();
        const copied = await savedItems(store);
        expect([copied.items.differences(), copied.items.copiedIds()]).toEqual([[{kind: "pick", tier: 1, expected: 1, found: 2}, {kind: "scrap", tier: 1, expected: 7, found: 11}], [bag.places[0].id]]);
        copied.world.stop();
    });
});

describe("any steps in any order", () => {
    for (const seed of SEEDS) {
        test(`seed ${seed}: after each of them the count is right, no stack is too large, no marked item exists twice, and a refused one changed nothing`, () => {
            const dice = new Dice(seed), store = new MemoryItemStore(), items = new Items(() => KINDS, store), kinds = KINDS.kinds.map(({id}) => id);
            const open: ItemContainer[] = [];
            const madeByMark = new Map<string, number>();
            let refused = 0, done = 0;
            const openOne = (): void => {
                const each = Object.assign(container(1 + dice.below(6), dice.chance(0.3) ? ["goods"] : []), {mostWeight: dice.chance(0.3) ? 4 : 0}), key = `k${dice.below(8)}`, known = open.findIndex(({key: opened}) => opened === key);
                items.open(each, key);
                if (known >= 0) open.splice(known, 1);
                open.push(each);
            };
            const textOfAll = (): string => JSON.stringify([open.map(({key, places}) => [key, places]), kinds.map(kind => items.madeAndUsed(kind))]);
            const makeSome = (bag: ItemContainer, kind: string, count: number): ItemRefusal | undefined => {
                const mark = dice.chance(0.3) ? `m${madeByMark.size}` : "", refusal = items.make(bag, {kind, count, maker: mark});
                if (mark !== "") madeByMark.set(mark, refusal === undefined ? count : 0);
                return refusal;
            };
            const step = (): ItemRefusal | undefined => {
                const bag = dice.pick(open), other = dice.pick(open), place = dice.below(7), kind = dice.pick(kinds), count = dice.chance(0.5) ? undefined : dice.below(8);
                switch (dice.below(9)) {
                    case 0:
                    case 8:
                        return makeSome(bag, kind, 1 + dice.below(kind === "scrap" ? 30 : 3));
                    case 1:
                        return items.useUp(bag, {kind, count: 1 + dice.below(4)});
                    case 2:
                        return items.useUpAt(bag, place);
                    case 3:
                        return items.wear(bag, place);
                    case 4:
                        return items.together(() => items.move({from: bag, place, to: other}) ?? items.move({from: other, place, to: bag, count}) ?? (dice.chance(0.3) ? REFUSED : undefined));
                    case 5:
                        return items.together(() => items.useUp(bag, {kind: "scrap", count: 2}) ?? items.make(other, {kind: "pipe", count: 1}));
                    default:
                        return items.move({from: bag, place, to: other, toPlace: dice.chance(0.5) ? dice.below(7) : undefined, count});
                }
            };
            openOne();
            for (let i = 0; i < STEPS; i++) {
                if (dice.chance(0.03)) openOne();
                if (dice.chance(0.02) && open.length > 1) {
                    const [gone] = open.splice(dice.below(open.length), 1);
                    if (dice.chance(0.3)) items.discard(gone);
                    else items.close(gone);
                }
                const before = textOfAll(), refusal = step();
                if (refusal === undefined) done++;
                else {
                    refused++;
                    expect(textOfAll()).toBe(before);
                }
                expect([items.differences(), items.copiedIds(), items.changedFromOutside()]).toEqual([[], [], []]);
                const stacks = open.flatMap(({places}) => places).filter(({count}) => count !== 0), marked = [...stacks, ...items.closedKeys.flatMap(key => store.get(key)!)].filter(({maker}) => maker !== "");
                expect(stacks.every(({kind, count, usesLeft}) => Number.isInteger(count) && count > 0 && count <= mostInPlace(KINDS.kindOf(kind)) && (kind === "pick" || kind === "helmet") === (usesLeft > 0))).toBe(true);
                for (const [mark, made] of madeByMark) expect(marked.reduce((sum, each) => each.maker === mark ? sum + each.count : sum, 0) <= made).toBe(true);
            }
            expect([done > STEPS / 5, refused > STEPS / 5]).toEqual([true, true]);
        });
    }
});
