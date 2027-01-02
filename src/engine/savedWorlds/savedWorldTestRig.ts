import {SAVED_COUNT, SAVED_NUMBER, savedMap, savedRecord} from "../saveData/savedShapes";
import {MemorySavedWorldStore} from "./memorySavedWorldStore";
import {savedCollection} from "./savedCollection";
import {SavedRecords} from "./savedRecords";
import {SavedWorld} from "./savedWorld";
import {savedWorldFormat} from "./savedWorldFormat";
import {savedWorldGone} from "./savedWorldStore";
import type {SavedBatch} from "./savedWorldStore";

export const PLAYERS = savedCollection("players", savedRecord({x: SAVED_NUMBER, bag: savedMap(SAVED_COUNT)}));
export const DROPPED = savedCollection("dropped", savedRecord({x: SAVED_NUMBER}));
export const MINE = savedWorldFormat({game: "mine", collections: [PLAYERS, DROPPED]});

const START_MS = 0;

export class ScriptedStore extends MemorySavedWorldStore {
    public readonly batches: SavedBatch[] = [];
    public failureOrNone: string | undefined;
    public isGoneOnce = false;
    private _letGo: (() => void) | undefined;
    private _held: Promise<void> | undefined;

    public hold(): void {
        this._held = new Promise(resolve => {
            this._letGo = resolve;
        });
    }

    public letGo(): void {
        this._letGo?.();
        this._held = undefined;
    }

    public override async save(batch: SavedBatch): Promise<void> {
        this.batches.push(batch);
        await this._held;
        if (this.isGoneOnce) {
            this.isGoneOnce = false;
            throw savedWorldGone("deleted");
        }
        if (this.failureOrNone !== undefined) throw new Error(this.failureOrNone);
        await super.save(batch);
    }
}

export class HandClock {
    private _nowMs = START_MS;
    private _tick: (() => void) | undefined;
    private _intervalMs = START_MS;

    public readonly now = (): number => this._nowMs;

    public readonly every = (intervalMs: number, tick: () => void): () => void => {
        this._intervalMs = intervalMs;
        this._tick = tick;
        return () => {
            this._tick = undefined;
        };
    };

    public get isTicking(): boolean {
        return this._tick !== undefined;
    }

    public async pass(intervals: number): Promise<void> {
        for (let interval = 0; interval < intervals; interval++) {
            this._nowMs += this._intervalMs;
            this._tick?.();
            await new Promise(resolve => setTimeout(resolve, 0));
        }
    }
}

export async function savedWorldOn(store: ScriptedStore, clock: HandClock): Promise<SavedWorld> {
    const {records} = await store.load(MINE);
    return new SavedWorld(MINE, new SavedRecords(MINE, records), store, clock);
}
