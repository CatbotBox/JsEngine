import {join} from "path";
import {Worker} from "worker_threads";
import {requireLoadableWorld, savedWorldGone} from "../../engine/savedWorlds";
import type {SavedBatch, SavedWorldIdentity, SavedWorldStore, StoredWorld} from "../../engine/savedWorlds";
import {SAVING_NEEDS_BUN} from "./savingNeedsBun";
import {sqliteWorldFile} from "./sqliteWorldFile";
import type {SqliteWorldFile} from "./sqliteWorldFile";

interface WorkerAnswer {
    readonly id: number;
    readonly result?: unknown;
    readonly failureOrNone?: string;
    readonly isWorldGone?: boolean;
}

interface WaitingRequest {
    readonly resolve: (result: unknown) => void;
    readonly reject: (error: Error) => void;
}

const WORLD_FILE = "world.sqlite";
const FIRST_REQUEST = 0;

function workerSource(): string {
    return `
        const {parentPort, workerData} = require("worker_threads");
        const file = (${sqliteWorldFile.toString()})(workerData, require);
        parentPort.on("message", ({id, action, argument}) => {
            try {
                parentPort.postMessage({id, result: file[action](argument)});
            } catch (error) {
                parentPort.postMessage({id, failureOrNone: error instanceof Error ? error.message : String(error), isWorldGone: error?.isWorldGone === true});
            }
        });
    `;
}

export class SqliteSavedWorldStore implements SavedWorldStore {
    public readonly location: string;
    private readonly _waiting = new Map<number, WaitingRequest>();
    private _worker: Worker | undefined;
    private _endedReason: string | undefined;
    private _problem: string | undefined;
    private _nextRequest = FIRST_REQUEST;

    public constructor(private readonly folder: string) {
        this.location = join(folder, WORLD_FILE);
    }

    public get problemOrNone(): string | undefined {
        return this._problem;
    }

    public async load({game, version}: SavedWorldIdentity): Promise<StoredWorld> {
        if (process.versions.bun === undefined) throw new Error(SAVING_NEEDS_BUN);
        const expected: SavedWorldIdentity = {game, version};
        this._worker ??= this.startedWorker();
        const found = await this.ask("inspect");
        if (found !== undefined) requireLoadableWorld(found, expected);
        return await this.ask("open", found ?? expected);
    }

    public async save(batch: SavedBatch): Promise<void> {
        this._problem = await this.ask("save", batch);
    }

    public async close(): Promise<void> {
        const worker = this._worker;
        if (worker === undefined) return;
        this._worker = undefined;
        try {
            if (this._endedReason === undefined) await this.request(worker, "close");
        } finally {
            this.end("the world was closed");
            await worker.terminate();
        }
    }

    private startedWorker(): Worker {
        const worker = new Worker(workerSource(), {eval: true, workerData: this.folder});
        worker.on("message", (answer: WorkerAnswer) => this.settle(answer));
        worker.on("error", error => this.end(`the part that writes to the disk crashed (${error instanceof Error ? error.message : String(error)}); restart the server`));
        worker.on("exit", () => this.end("the part that writes to the disk ended; restart the server"));
        return worker;
    }

    private ask<Action extends keyof SqliteWorldFile>(action: Action, ...[argument]: Parameters<SqliteWorldFile[Action]>): Promise<ReturnType<SqliteWorldFile[Action]>> {
        const worker = this._worker;
        if (worker === undefined) return Promise.reject(new Error(this._endedReason ?? "the world isn't open"));
        return this.request(worker, action, argument);
    }

    private request<Result>(worker: Worker, action: keyof SqliteWorldFile, argument?: unknown): Promise<Result> {
        if (this._endedReason !== undefined) return Promise.reject(new Error(this._endedReason));
        const id = this._nextRequest++;
        return new Promise<Result>((resolve, reject) => {
            this._waiting.set(id, {resolve: result => resolve(result as Result), reject});
            worker.postMessage({id, action, argument});
        });
    }

    private settle({id, result, failureOrNone, isWorldGone}: WorkerAnswer): void {
        const waiting = this._waiting.get(id);
        this._waiting.delete(id);
        if (failureOrNone === undefined) waiting?.resolve(result);
        else waiting?.reject(isWorldGone === true ? savedWorldGone(failureOrNone) : new Error(failureOrNone));
    }

    private end(reason: string): void {
        this._endedReason ??= reason;
        const waiting = [...this._waiting.values()];
        this._waiting.clear();
        for (const {reject} of waiting) reject(new Error(this._endedReason));
    }
}
