import {writeSync} from "fs";
import {System} from "../../../src/engine/core";
import type {World} from "../../../src/engine/core";
import {SAVED_COUNT, SAVED_NUMBER, SAVED_TEXT, savedList, savedRecord} from "../../../src/engine/saveData";
import {openSavedWorld, savedCollection, SavedWorld, savedWorldFormat, SavedWorldPlace, savedWorldReady} from "../../../src/engine/savedWorlds";
import type {SavedBatch, SavedWorldIdentity, SavedWorldStore, StoredWorld} from "../../../src/engine/savedWorlds";
import {Dice} from "../../../src/engine/testing/dice";
import {runGameServer} from "../../../src/hosts/server";
import {nodePlatform} from "../../../src/hosts/terminal";
import {ItemWorldMode, SECOND_MS} from "./itemWorldReports";
import type {ItemWorldReport} from "./itemWorldReports";

const [MODE, SEED] = process.argv.slice(2);
const STANDARD_OUTPUT = 1;
const OWNERS = 200;
const ITEMS = 1000;
const MOVES_PER_TICK = 20;
const TILE_CHANGES_PER_TICK = 9;
const TILE_PIECES = 625;
const PIECE_TILES = 256;
const TO_THE_GROUND_CHANCE = 0.3;
const FROM_THE_GROUND_CHANCE = 0.3;
const SLOW_DISK_MS = 8000;
const TICKS_BEFORE_THE_CRASH = 150;
const CLOCK_KEY = "clock";

const OWNED = savedCollection("owners", savedRecord({x: SAVED_NUMBER, items: savedList(SAVED_COUNT)}));
const DROPPED = savedCollection("dropped", savedRecord({item: SAVED_COUNT}));
const TILES = savedCollection("tiles", SAVED_TEXT);
const CLOCK = savedCollection("clock", savedRecord({savedAtMs: SAVED_COUNT}));
const FORMAT = savedWorldFormat({game: "item test", collections: [OWNED, DROPPED, TILES, CLOCK]});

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
        if (MODE === ItemWorldMode.SlowDisk) await new Promise(resolve => setTimeout(resolve, SLOW_DISK_MS));
        await this.store.save(batch);
        report({kind: "saved"});
    }

    public close(): Promise<void> {
        return this.store.close();
    }
}

interface Owner {
    x: number;
    readonly items: number[];
}

class ItemMovingSystem extends System {
    private readonly _dice = new Dice(Number(SEED));
    private readonly _owners: Owner[] = [];
    private readonly _ground = new Set<number>();
    private _started = false;
    private _ticks = 0;
    private _allTicks = 0;
    private _longestGapMs = 0;
    private _lastTickMs = 0;

    public override onCreate(): void {
        this.requireResourceForUpdate(SavedWorld);
    }

    public onUpdate(): void {
        const saved = this.world.resources.get(SavedWorld), nowMs = performance.now();
        if (!this._started) this.start(saved);
        else this._longestGapMs = Math.max(this._longestGapMs, nowMs - this._lastTickMs);
        this._lastTickMs = nowMs;
        this._ticks++;
        if (++this._allTicks === TICKS_BEFORE_THE_CRASH && MODE === ItemWorldMode.CrashInAMove) this.crashInAMove(saved);
        for (let move = 0; move < MOVES_PER_TICK; move++) this.moveItem(saved);
        for (let change = 0; change < TILE_CHANGES_PER_TICK; change++) saved.set(TILES, `${this._dice.below(TILE_PIECES)}`, String.fromCharCode(97 + this._dice.below(26)).repeat(PIECE_TILES));
    }

    private start(saved: SavedWorld): void {
        this._started = true;
        const isNew = saved.get(CLOCK, CLOCK_KEY) === undefined;
        for (let owner = 0; owner < OWNERS; owner++) this._owners.push({x: owner, items: saved.get(OWNED, `${owner}`)?.items ?? []});
        for (const [, {item}] of saved.entries(DROPPED)) this._ground.add(item);
        const items = [...this._owners.flatMap(owner => owner.items), ...this._ground];
        report({kind: "loaded", isNew, items: items.length, differentItems: new Set(items).size, expectedItems: ITEMS, savedAtMs: saved.get(CLOCK, CLOCK_KEY)?.savedAtMs ?? 0, records: saved.keys(TILES).length + saved.keys(OWNED).length});
        if (isNew) for (let item = 0; item < ITEMS; item++) this._owners[item % OWNERS].items.push(item);
        this._owners.forEach((owner, index) => saved.follow(OWNED, `${index}`, () => owner));
        saved.follow(CLOCK, CLOCK_KEY, () => ({savedAtMs: Date.now()}));
        setInterval(() => this.reportSecond(saved), SECOND_MS);
        if (MODE === ItemWorldMode.SaveWithoutPause) void this.saveWithoutPause(saved);
    }

    private crashInAMove(saved: SavedWorld): never {
        const item = this._owners.find(({items}) => items.length > 0)!.items.pop()!;
        saved.set(DROPPED, `${ITEMS}`, {item});
        throw new Error("a mistake in the game, between the two halves of a move");
    }

    private reportSecond(saved: SavedWorld): void {
        report({kind: "second", ticks: this._ticks, longestGapMs: this._longestGapMs, ...saved.status});
        this._ticks = this._longestGapMs = 0;
    }

    private async saveWithoutPause(saved: SavedWorld): Promise<never> {
        for (;;) {
            await saved.saveNow();
            await new Promise(resolve => setTimeout(resolve, 0));
        }
    }

    private moveItem(saved: SavedWorld): void {
        const from = this._dice.pick(this._owners), to = this._dice.pick(this._owners);
        from.x += this._dice.signedUpTo(1);
        if (this._dice.chance(FROM_THE_GROUND_CHANCE)) {
            const [item] = this._ground;
            if (item === undefined) return;
            this._ground.delete(item);
            saved.remove(DROPPED, `${item}`);
            to.items.push(item);
            return;
        }
        const item = from.items.pop();
        if (item === undefined) return;
        if (!this._dice.chance(TO_THE_GROUND_CHANCE)) {
            to.items.push(item);
            return;
        }
        this._ground.add(item);
        saved.set(DROPPED, `${item}`, {item});
    }
}

async function start(world: World): Promise<void> {
    const {store} = world.resources.get(SavedWorldPlace);
    world.resources.insert(new SavedWorldPlace(new ReportingStore(store)));
    openSavedWorld(world, FORMAT);
    world.createSystem(ItemMovingSystem);
    await savedWorldReady(world);
}

void runGameServer(nodePlatform(), "Item test", {defaultPort: 0}, start);
