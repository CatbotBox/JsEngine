import {writeSync} from "fs";
import {System} from "../../../src/engine/core";
import type {World} from "../../../src/engine/core";
import {ITEM_COLLECTIONS, ItemContainer, ItemKind, ItemKinds, ITEM_SYSTEMS, openItems, SavedItemStore} from "../../../src/engine/items";
import type {Items} from "../../../src/engine/items";
import {SAVED_COUNT, savedRecord} from "../../../src/engine/saveData";
import {openSavedWorld, savedCollection, SavedWorld, savedWorldFormat, SavedWorldPlace, savedWorldReady} from "../../../src/engine/savedWorlds";
import type {SavedBatch, SavedWorldIdentity, SavedWorldStore, StoredWorld} from "../../../src/engine/savedWorlds";
import {createSystems, NetworkRoles} from "../../../src/engine/core";
import {Dice} from "../../../src/engine/testing/dice";
import {runGameServer} from "../../../src/hosts/server";
import {nodePlatform} from "../../../src/hosts/terminal";
import {ItemWorldMode} from "../savedWorlds/itemWorldReports";
import type {ItemWorldReport} from "../savedWorlds/itemWorldReports";

const [MODE, SEED] = process.argv.slice(2);
const STANDARD_OUTPUT = 1;
const BAGS = 200;
const TOOLS = 400;
const BAG_PLACES = 12;
const STEPS_PER_TICK = 30;
const MOST_BUNDLES = 60;
const TICKS_BEFORE_THE_CRASH = 150;
const CLOCK_KEY = "clock";
const PICK = "pick";
const SCRAP = "scrap";
const PIPE = "pipe";

const CLOCK = savedCollection("clock", savedRecord({savedAtMs: SAVED_COUNT}));
const FORMAT = savedWorldFormat({game: "item bags", collections: [...ITEM_COLLECTIONS, CLOCK]});

function report(line: ItemWorldReport): void {
    writeSync(STANDARD_OUTPUT, `${JSON.stringify(line)}\n`);
}

class ReportingStore implements SavedWorldStore {
    public constructor(private readonly store: SavedWorldStore) {
    }

    public get location(): string {
        return this.store.location;
    }

    public get problemOrNone(): string | undefined {
        return this.store.problemOrNone;
    }

    public load(expected: SavedWorldIdentity): Promise<StoredWorld> {
        return this.store.load(expected);
    }

    public async save(batch: SavedBatch): Promise<void> {
        report({kind: "saving", records: batch.changes.length});
        await this.store.save(batch);
        report({kind: "saved"});
    }

    public close(): Promise<void> {
        return this.store.close();
    }
}

function container(size: number): ItemContainer {
    return Object.assign(new ItemContainer(), {size});
}

class BagSystem extends System {
    private readonly dice = new Dice(Number(SEED));
    private readonly bags: ItemContainer[] = [];
    private readonly bundles: ItemContainer[] = [];
    private nextBundle = 0;
    private ticks = 0;
    private hasStarted = false;

    protected override onCreate(): void {
        this.requireResourceForUpdate(SavedWorld);
    }

    public onUpdate(): void {
        const saved = this.world.resources.get(SavedWorld), items = openItems(this.world, new SavedItemStore(saved));
        if (!this.hasStarted) this.start(saved, items);
        if (++this.ticks === TICKS_BEFORE_THE_CRASH && MODE === ItemWorldMode.CrashInAMove) this.crashInATrade(items);
        for (let step = 0; step < STEPS_PER_TICK; step++) this.act(items);
    }

    private start(saved: SavedWorld, items: Items): void {
        this.hasStarted = true;
        const isNew = saved.get(CLOCK, CLOCK_KEY) === undefined, marks = saved.entries(ITEM_COLLECTIONS[0]).flatMap(([, stacks]) => stacks).filter(({id}) => id !== "").map(({id}) => id), addUp = items.differences().length === 0;
        report({kind: "loaded", isNew, items: addUp ? marks.length : -1, differentItems: new Set(marks).size, expectedItems: TOOLS, savedAtMs: saved.get(CLOCK, CLOCK_KEY)?.savedAtMs ?? 0, records: items.closedKeys.length});
        for (let index = 0; index < BAGS; index++) {
            const bag = container(BAG_PLACES);
            items.open(bag, `bag/${index}`);
            this.bags.push(bag);
        }
        if (isNew) for (let tool = 0; tool < TOOLS; tool++) items.make(this.bags[tool % BAGS], {kind: PICK, count: 1});
        for (const key of items.closedKeys) {
            const bundle = container(1);
            items.open(bundle, key);
            this.bundles.push(bundle);
            this.nextBundle = Math.max(this.nextBundle, Number(key.split("/")[1]) + 1);
        }
        saved.follow(CLOCK, CLOCK_KEY, () => ({savedAtMs: Date.now()}));
        if (MODE === ItemWorldMode.SaveWithoutPause) void this.saveWithoutPause(saved);
    }

    private async saveWithoutPause(saved: SavedWorld): Promise<never> {
        for (;;) {
            await saved.saveNow();
            await new Promise(resolve => setTimeout(resolve, 0));
        }
    }

    private crashInATrade(items: Items): never {
        const [first, second] = this.bags;
        items.together(() => {
            items.move({from: first, place: first.places.findIndex(({count}) => count > 0), to: second});
            throw new Error("a mistake in the game, between the two halves of a trade");
        });
        throw new Error("the trade went through");
    }

    private act(items: Items): void {
        const {dice} = this, index = dice.below(BAGS), bag = this.bags[index], other = dice.pick(this.bags), place = dice.below(BAG_PLACES), otherPlace = dice.below(BAG_PLACES);
        switch (dice.below(9)) {
            case 0:
                items.make(bag, {kind: SCRAP, count: 1 + dice.below(9)});
                return;
            case 1:
                items.together(() => items.useUp(bag, {kind: SCRAP, count: 3}) ?? items.make(bag, {kind: PIPE, count: 1}));
                return;
            case 2:
                items.useUp(bag, {kind: PIPE});
                return;
            case 3:
                this.wearTool(items, bag, place);
                return;
            case 4:
                this.drop(items, bag, place);
                return;
            case 5:
                this.pickUp(items, bag);
                return;
            case 6: {
                items.close(bag);
                const again = container(BAG_PLACES);
                items.open(again, `bag/${index}`);
                this.bags[index] = again;
                return;
            }
            case 7:
                items.together(() => items.move({from: bag, place, to: other}) ?? items.move({from: other, place: otherPlace, to: bag}));
                return;
            default:
                items.move({from: bag, place, to: other, toPlace: dice.chance(0.5) ? otherPlace : undefined, count: dice.chance(0.5) ? 1 : undefined});
        }
    }

    private wearTool(items: Items, bag: ItemContainer, place: number): void {
        const {kind, usesLeft} = bag.at(place);
        if (kind !== PICK) return;
        if (usesLeft > 1) items.wear(bag, place);
        else items.together(() => items.wear(bag, place) ?? items.make(bag, {kind: PICK, count: 1}));
    }

    private drop(items: Items, bag: ItemContainer, place: number): void {
        if (bag.at(place).count === 0 || this.bundles.length >= MOST_BUNDLES) return;
        const bundle = container(1);
        items.open(bundle, `ground/${this.nextBundle++}`);
        items.move({from: bag, place, to: bundle});
        this.bundles.push(bundle);
    }

    private pickUp(items: Items, bag: ItemContainer): void {
        const bundle = this.bundles.at(-1);
        if (bundle === undefined || items.move({from: bundle, place: 0, to: bag}) !== undefined) return;
        this.bundles.pop();
        items.discard(bundle);
    }
}

function kindsOfTest(): ItemKinds {
    return Object.assign(new ItemKinds(), {kinds: [{id: PICK, uses: 20}, {id: SCRAP, mostInPlace: 20}, {id: PIPE, mostInPlace: 5}].map(fields => Object.assign(new ItemKind(), fields))});
}

async function start(world: World): Promise<void> {
    const {store} = world.resources.get(SavedWorldPlace);
    world.resources.insert(new SavedWorldPlace(new ReportingStore(store)));
    world.resources.insert(kindsOfTest());
    openSavedWorld(world, FORMAT);
    createSystems(world, [...ITEM_SYSTEMS, BagSystem], NetworkRoles.Server);
    await savedWorldReady(world);
}

void runGameServer(nodePlatform(), "Item bags", {defaultPort: 0}, start);
