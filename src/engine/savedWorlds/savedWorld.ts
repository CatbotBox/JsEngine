import {Resource} from "../core/resource";
import {errorText} from "../debugging/errorText";
import {MS_PER_SECOND} from "../math/units";
import type {SavedCollection} from "./savedCollection";
import type {FollowedValue, SavedRecords} from "./savedRecords";
import type {SavedWorldFormat} from "./savedWorldFormat";
import {isSavedWorldGone} from "./savedWorldStore";
import type {SavedWorldStore} from "./savedWorldStore";

export const SAVE_INTERVAL_MS = 1000;
export const SLOW_SAVE_MS = 5000;

const IDLE_CHECK_MS = 10_000;
const LONGEST_RETRY_PAUSE_MS = 15_000;
const RETRY_PAUSE_GROWTH = 2;
const REPEATED_WARNING_MS = 60_000;
const CLOSING_RETRY_PAUSE_MS = 200;
const NO_PAUSE_MS = 0;
const NEVER = -Infinity;
const MS_DECIMALS = 0;

export interface SavedWorldStatus {
    readonly failureOrNone: string | undefined;
    readonly problemOrNone: string | undefined;
    readonly waitingRecords: number;
    readonly msSinceSaved: number;
}

export interface SavedWorldClock {
    readonly now: () => number;
    readonly every: (intervalMs: number, tick: () => void) => () => void;
}

interface RunningSave {
    readonly startedAtMs: number;
    readonly done: Promise<void>;
}

function pause(ms: number): Promise<void> {
    return new Promise(resolve => void setTimeout(resolve, ms));
}

function within(work: Promise<unknown>, ms: number): Promise<void> {
    return new Promise(resolve => {
        const timer = setTimeout(resolve, Math.max(ms, NO_PAUSE_MS));
        const settle = (): void => {
            clearTimeout(timer);
            resolve();
        };
        work.then(settle, settle);
    });
}

export class SavedWorld extends Resource {
    private readonly _stopTicking: () => void;
    private _running: RunningSave | undefined;
    private _closing: Promise<SavedWorldStatus> | undefined;
    private _ended = false;
    private _sendsWholeWorld = false;
    private _failure: string | undefined;
    private _shownProblem: string | undefined;
    private _savedAtMs: number;
    private _askedStoreAtMs: number;
    private _warnedAtMs = NEVER;
    private _nextTryAtMs = NEVER;
    private _retryPauseMs = NO_PAUSE_MS;

    public constructor(private readonly format: SavedWorldFormat, private readonly records: SavedRecords, private readonly store: SavedWorldStore, private readonly clock: SavedWorldClock) {
        super();
        this._savedAtMs = this._askedStoreAtMs = clock.now();
        this._stopTicking = clock.every(SAVE_INTERVAL_MS, () => this.saveWhenDue());
    }

    public get location(): string {
        return this.store.location;
    }

    public get status(): SavedWorldStatus {
        return {failureOrNone: this._failure ?? this.slowness(), problemOrNone: this.store.problemOrNone, waitingRecords: this.records.waitingCount, msSinceSaved: this.clock.now() - this._savedAtMs};
    }

    public has(collection: SavedCollection<any>, key: string): boolean {
        return this.records.has(collection, key);
    }

    public get<T>(collection: SavedCollection<T>, key: string): T | undefined {
        return this.records.get(collection, key);
    }

    public keys(collection: SavedCollection<any>): readonly string[] {
        return this.records.keys(collection);
    }

    public entries<T>(collection: SavedCollection<T>): readonly (readonly [string, T])[] {
        return this.keys(collection).map(key => [key, this.records.get(collection, key)!] as const);
    }

    public set<T>(collection: SavedCollection<T>, key: string, value: NoInfer<T>): void {
        if (!this._ended) this.records.set(collection, key, value);
    }

    public remove(collection: SavedCollection<any>, key: string): void {
        if (!this._ended) this.records.remove(collection, key);
    }

    public follow<T>(collection: SavedCollection<T>, key: string, read: FollowedValue<NoInfer<T>>): void {
        if (!this._ended) this.records.follow(collection, key, read);
    }

    public release(collection: SavedCollection<any>, key: string): void {
        if (!this._ended) this.records.release(collection, key);
    }

    public async saveNow(): Promise<SavedWorldStatus> {
        while (this._running !== undefined) await this._running.done;
        if (!this._ended && this.collected()) await this.send();
        return this.status;
    }

    public close(withinMs: number): Promise<SavedWorldStatus> {
        return this._closing ??= this.saveLast(this.clock.now() + withinMs);
    }

    public abandon(): void {
        if (this._ended) return;
        this.end();
        void this.store.close().catch(() => undefined);
    }

    private end(): void {
        this._ended = true;
        this._stopTicking();
    }

    private saveWhenDue(): void {
        const nowMs = this.clock.now();
        this.showStoreProblem();
        if (this._running !== undefined) {
            const slowness = this.slowness();
            if (slowness !== undefined) this.warn(slowness);
            return;
        }
        if (nowMs >= this._nextTryAtMs && this.collected()) void this.send();
    }

    private collected(): boolean {
        try {
            this.records.collectFollowed();
            return true;
        } catch (error) {
            this.fail(errorText(error));
            return false;
        }
    }

    private send(): Promise<void> {
        if (this._running !== undefined) return this._running.done;
        const startedAtMs = this.clock.now();
        if (this.records.waitingCount === 0 && !this._ended && startedAtMs - this._askedStoreAtMs < IDLE_CHECK_MS) {
            this.succeed(startedAtMs);
            return Promise.resolve();
        }
        this._askedStoreAtMs = startedAtMs;
        const done = this.store.save({version: this.format.version, changes: this.records.takeWaiting().changes, isWholeWorld: this._sendsWholeWorld}).then(() => {
            this._sendsWholeWorld = false;
            this.records.settleSaved();
            this._running = undefined;
            this.succeed(startedAtMs);
        }, error => {
            this._running = undefined;
            if (isSavedWorldGone(error)) {
                this.records.settleGone();
                this._sendsWholeWorld = true;
                console.error(`THE SAVED WORLD OF "${this.format.game}" IS GONE: ${errorText(error)}. It is written again from memory.`);
                return this._ended ? undefined : this.send();
            }
            this.records.settleFailed();
            this.fail(errorText(error));
            return undefined;
        });
        this._running = {startedAtMs, done};
        return done;
    }

    private async saveLast(deadlineMs: number): Promise<SavedWorldStatus> {
        if (this._ended) return this.status;
        this.end();
        const canSave = this.collected(), leftMs = (): number => deadlineMs - this.clock.now();
        if (!canSave && this._running !== undefined) await within(this._running.done, leftMs());
        for (let isChecked = false; canSave && (!isChecked || this.records.waitingCount > 0 || this._running !== undefined) && leftMs() > NO_PAUSE_MS;) {
            isChecked = this._running === undefined;
            await within(this.send(), leftMs());
            if (this._failure !== undefined && leftMs() > NO_PAUSE_MS) await pause(Math.min(CLOSING_RETRY_PAUSE_MS, leftMs()));
        }
        const status = this.status;
        await within(this.store.close(), leftMs());
        return status;
    }

    private slowness(): string | undefined {
        if (this._running === undefined) return undefined;
        const waitedMs = this.clock.now() - this._running.startedAtMs;
        return waitedMs < SLOW_SAVE_MS ? undefined : `${this.store.location} hasn't answered for ${(waitedMs / MS_PER_SECOND).toFixed(MS_DECIMALS)} s`;
    }

    private succeed(savedAtMs: number): void {
        const hadWarned = this._warnedAtMs !== NEVER;
        this._savedAtMs = savedAtMs;
        this._failure = undefined;
        this._warnedAtMs = this._nextTryAtMs = NEVER;
        this._retryPauseMs = NO_PAUSE_MS;
        if (hadWarned) console.log(`The world of "${this.format.game}" is being saved again; nothing was lost.`);
    }

    private fail(reason: string): void {
        this._failure = reason;
        this._retryPauseMs = Math.min(Math.max(this._retryPauseMs * RETRY_PAUSE_GROWTH, SAVE_INTERVAL_MS), LONGEST_RETRY_PAUSE_MS);
        this._nextTryAtMs = this.clock.now() + this._retryPauseMs;
        this.warn(reason);
    }

    private warn(reason: string): void {
        const nowMs = this.clock.now();
        if (nowMs - this._warnedAtMs < REPEATED_WARNING_MS) return;
        this._warnedAtMs = nowMs;
        const savedSecondsAgo = ((nowMs - this._savedAtMs) / MS_PER_SECOND).toFixed(MS_DECIMALS);
        console.error(`THE WORLD OF "${this.format.game}" IS NOT BEING SAVED: ${reason}. The game goes on and tries again. What changed since the last save ${savedSecondsAgo} s ago (${this.records.waitingCount} records so far) is only in memory and is lost if the server stops now.`);
    }

    private showStoreProblem(): void {
        const problem = this.store.problemOrNone;
        if (problem === this._shownProblem) return;
        this._shownProblem = problem;
        if (problem !== undefined) console.error(problem);
    }
}
