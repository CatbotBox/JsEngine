import {ItemContainer, ItemKind, ItemKinds, Items, WornItems} from "@jsengine/engine/items";
import type {ItemStore} from "@jsengine/engine/items";
import {MemoryItemStore} from "@jsengine/engine/items";
import {describe, expect, test} from "@jsengine/engine/testing";
import {CraftingConfig, CraftRecipe} from "../../generated/resources";
import {afterBlow, craft, missingFor, repairWith} from "./craft";
import type {Recipe} from "./craft";
import {chosenOf, mostWornOut, workAt} from "./stationWork";
import {putOn, takeBasicTool, wornAt, WornPlace} from "./tools";

const SCRAP = "scrap";
const PLATE = "plate";
const ROUGH_PICK = "roughPick";
const ROUGH_HAMMER = "roughHammer";
const STEEL_PICK = "steelPick";
const PICK_USES = 10;
const PLATE_RECIPE: Recipe = {makes: PLATE, count: 1, needs: [{kind: SCRAP, count: 5}], work: 100};
const PICK_RECIPE: Recipe = {makes: STEEL_PICK, count: 1, needs: [{kind: PLATE, count: 2}, {kind: SCRAP, count: 1}], work: 100};

const KINDS = Object.assign(new ItemKinds(), {
    kinds: [
        {id: SCRAP, mostInPlace: 20}, {id: PLATE, mostInPlace: 10}, {id: ROUGH_PICK, uses: PICK_USES, tags: ["hand", "basic"]}, {id: ROUGH_HAMMER, uses: PICK_USES, tags: ["hand", "basic"]}, {id: STEEL_PICK, uses: PICK_USES, tags: ["hand"]},
    ].map(fields => Object.assign(new ItemKind(), fields)),
});

function rig(size = 6, store: ItemStore = new MemoryItemStore()) {
    const items = new Items(() => KINDS, store), bag = Object.assign(new ItemContainer(), {size});
    const worn = Object.assign(new WornItems(), {named: Object.values(WornPlace).map(name => ({name, accepts: [name]}))});
    items.open(bag, "bag/1");
    items.open(worn, "worn/1");
    return {items, bag, worn, belongings: {bag, worn}, addsUp: () => items.differences().length === 0 && items.copiedIds().length === 0};
}

describe("the work at a station", () => {
    const made = (id: string): CraftRecipe => Object.assign(new CraftRecipe(), {id, station: "bench", makes: id, count: 1, work: 100, needs: []}), config = Object.assign(new CraftingConfig(), {recipes: [made(STEEL_PICK), made(PLATE)], repair: made(""), repairsBelow: 0.8});

    test("offers a repair last, and only for better things that are worn enough", () => {
        const {items, bag, belongings} = rig();
        items.make(bag, {kind: ROUGH_PICK, count: 1});
        items.make(bag, {kind: STEEL_PICK, count: 1});
        items.wear(bag, 0, 9);
        items.wear(bag, 1, 1);
        expect([mostWornOut(belongings, KINDS, 0.8), workAt("bench", config, belongings, KINDS).length, workAt("smelter", config, belongings, KINDS).length]).toEqual([undefined, 2, 0]);
        items.wear(bag, 1, 4);
        expect(workAt("bench", config, belongings, KINDS).map(({repairs}) => repairs?.kind)).toEqual([undefined, undefined, STEEL_PICK]);
    });

    test("a choice stays in the list when the repair is done", () => {
        const {belongings} = rig(), works = workAt("bench", config, belongings, KINDS);
        expect([chosenOf(works, 2)?.recipe.id, chosenOf(works, 0)?.recipe.id, chosenOf([], 0)]).toEqual([PLATE, STEEL_PICK, undefined]);
    });
});

describe("crafting", () => {
    test("uses what it needs and makes the thing, in one step", () => {
        const {items, bag, addsUp} = rig();
        items.make(bag, {kind: SCRAP, count: 12});
        expect([craft(items, bag, PLATE_RECIPE), craft(items, bag, PLATE_RECIPE), craft(items, bag, PICK_RECIPE)]).toEqual([undefined, undefined, undefined]);
        expect([bag.countOf(SCRAP), bag.countOf(PLATE), bag.countOf(STEEL_PICK), addsUp()]).toEqual([1, 0, 1, true]);
    });

    test("takes nothing when something is missing, also when the first part was there", () => {
        const {items, bag, addsUp} = rig();
        items.make(bag, {kind: PLATE, count: 2});
        expect(missingFor(PICK_RECIPE, bag)?.kind).toBe(SCRAP);
        expect(craft(items, bag, PICK_RECIPE)?.reason).toBe("notEnough");
        expect([bag.countOf(PLATE), bag.countOf(STEEL_PICK), addsUp()]).toEqual([2, 0, true]);
    });

    test("takes nothing when the thing has no room", () => {
        const {items, bag} = rig(1);
        items.make(bag, {kind: SCRAP, count: 20});
        expect(craft(items, bag, PLATE_RECIPE)?.reason).toBe("noRoom");
        expect(bag.countOf(SCRAP)).toBe(20);
    });

    test("is finished after enough work, and what is over counts for the next", () => {
        expect([afterBlow(0, 20, PLATE_RECIPE), afterBlow(80, 20, PLATE_RECIPE), afterBlow(90, 25, PLATE_RECIPE)]).toEqual([{done: 20, isFinished: false}, {done: 0, isFinished: true}, {done: 15, isFinished: true}]);
    });

    test("a repair costs its material and makes the thing whole", () => {
        const {items, bag} = rig();
        items.make(bag, {kind: STEEL_PICK, count: 1});
        items.wear(bag, 0, 7);
        expect(repairWith(items, bag, 0, bag, [{kind: PLATE}])?.reason).toBe("notEnough");
        expect(bag.at(0).usesLeft).toBe(3);
        items.make(bag, {kind: PLATE, count: 1});
        expect(repairWith(items, bag, 0, bag, [{kind: PLATE}])).toBeUndefined();
        expect([bag.at(0).usesLeft, bag.countOf(PLATE)]).toEqual([PICK_USES, 0]);
    });
});

describe("the tool rack", () => {
    test("gives a basic tool and takes the old one back", () => {
        const {items, worn, bag, belongings, addsUp} = rig();
        takeBasicTool(items, KINDS, belongings, ROUGH_PICK);
        takeBasicTool(items, KINDS, belongings, ROUGH_HAMMER);
        expect([wornAt(worn, WornPlace.Hand).kind, bag.isEmpty, addsUp()]).toEqual([ROUGH_HAMMER, true, true]);
    });

    test("puts a tool somebody made into the bag, and changes nothing when the bag is full", () => {
        const {items, worn, bag, belongings} = rig(1);
        items.make(bag, {kind: STEEL_PICK, count: 1});
        putOn(items, belongings, 0, WornPlace.Hand);
        takeBasicTool(items, KINDS, belongings, ROUGH_HAMMER);
        expect([wornAt(worn, WornPlace.Hand).kind, bag.countOf(STEEL_PICK)]).toEqual([ROUGH_HAMMER, 1]);
        putOn(items, belongings, 0, WornPlace.Hand);
        items.useUp(bag, {kind: ROUGH_HAMMER});
        items.make(bag, {kind: SCRAP, count: 20});
        expect(takeBasicTool(items, KINDS, belongings, ROUGH_HAMMER)?.reason).toBe("noRoom");
        expect(wornAt(worn, WornPlace.Hand).kind).toBe(STEEL_PICK);
    });

    test("a worn-out basic tool is whole again after a walk to the rack", () => {
        const {items, worn, belongings} = rig();
        takeBasicTool(items, KINDS, belongings, ROUGH_PICK);
        items.wear(worn, worn.placeNamed(WornPlace.Hand), 6);
        takeBasicTool(items, KINDS, belongings, ROUGH_PICK);
        expect(wornAt(worn, WornPlace.Hand).usesLeft).toBe(PICK_USES);
    });
});
