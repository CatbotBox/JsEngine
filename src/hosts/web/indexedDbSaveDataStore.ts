import {isSaveDataKey} from "../../engine/saveData";
import type {SaveDataStore, SaveDataTexts} from "../../engine/saveData";
import {SaveDataLocks} from "./saveDataLocks";
import type {NamedLocks} from "./saveDataLocks";

export type IndexedDbRequestEvent = "success" | "error" | "upgradeneeded" | "blocked";
export type IndexedDbTransactionEvent = "complete" | "error" | "abort";
export type IndexedDbTransactionMode = "readonly" | "readwrite";

export interface IndexedDbRequest<T> {
    readonly result: T;
    readonly error: unknown;
    addEventListener(type: IndexedDbRequestEvent, listener: () => void): void;
}

export interface IndexedDbObjectStore {
    getAll(): IndexedDbRequest<unknown[]>;
    getAllKeys(): IndexedDbRequest<unknown[]>;
    put(value: string, key: string): unknown;
    delete(key: string): unknown;
}

export interface IndexedDbTransaction {
    readonly error: unknown;
    objectStore(name: string): IndexedDbObjectStore;
    addEventListener(type: IndexedDbTransactionEvent, listener: () => void): void;
}

export interface IndexedDbDatabase {
    readonly objectStoreNames: {contains(name: string): boolean};
    createObjectStore(name: string): unknown;
    transaction(storeName: string, mode: IndexedDbTransactionMode): IndexedDbTransaction;
    addEventListener(type: "versionchange", listener: () => void): void;
    close(): void;
}

export interface IndexedDbFactory {
    open(name: string, version: number): IndexedDbRequest<IndexedDbDatabase>;
}

const DATABASE_VERSION = 1;
const DOCUMENTS_STORE = "documents";
const DATABASE_PREFIX = "jsengine-save/";
const READ_ONLY: IndexedDbTransactionMode = "readonly";
const READ_WRITE: IndexedDbTransactionMode = "readwrite";

export function indexedDbSaveDataName(gameName: string): string {
    return DATABASE_PREFIX + gameName;
}

function resultOf<T>(request: IndexedDbRequest<T>): Promise<T> {
    return new Promise((resolve, reject) => {
        request.addEventListener("success", () => resolve(request.result));
        request.addEventListener("error", () => reject(request.error));
    });
}

function completionOf(transaction: IndexedDbTransaction): Promise<void> {
    return new Promise((resolve, reject) => {
        transaction.addEventListener("complete", () => resolve());
        transaction.addEventListener("error", () => reject(transaction.error));
        transaction.addEventListener("abort", () => reject(transaction.error ?? new Error("the IndexedDB transaction was aborted")));
    });
}

function openDatabase(factory: IndexedDbFactory, name: string): Promise<IndexedDbDatabase> {
    const request = factory.open(name, DATABASE_VERSION);
    request.addEventListener("upgradeneeded", () => {
        if (!request.result.objectStoreNames.contains(DOCUMENTS_STORE)) request.result.createObjectStore(DOCUMENTS_STORE);
    });
    const blocked = new Promise<never>((_, reject) => request.addEventListener("blocked", () => reject(new Error("another tab holds an older version of the save database open"))));
    return Promise.race([resultOf(request), blocked]).then(database => {
        database.addEventListener("versionchange", () => database.close());
        return database;
    });
}

export class IndexedDbSaveDataStore implements SaveDataStore {
    public readonly location: string;
    private readonly _locks: SaveDataLocks;
    private _database: Promise<IndexedDbDatabase> | undefined;

    public constructor(private readonly _factory: IndexedDbFactory, private readonly _name: string, locksOrNone?: NamedLocks) {
        this.location = `IndexedDB database "${_name}"`;
        this._locks = new SaveDataLocks(locksOrNone, `${_name}/`);
    }

    public async readAll(): Promise<SaveDataTexts> {
        const store = (await this.database()).transaction(DOCUMENTS_STORE, READ_ONLY).objectStore(DOCUMENTS_STORE);
        const [keys, values] = await Promise.all([resultOf(store.getAllKeys()), resultOf(store.getAll())]);
        const texts = new Map<string, string>();
        keys.forEach((key, index) => {
            const text = values[index];
            if (typeof key === "string" && isSaveDataKey(key) && typeof text === "string") texts.set(key, text);
        });
        return texts;
    }

    public write(key: string, text: string): Promise<void> {
        return this.change(store => store.put(text, key));
    }

    public async remove(key: string): Promise<void> {
        await this.change(store => store.delete(key));
        this._locks.release(key);
    }

    public hold(key: string): Promise<boolean> {
        return this._locks.hold(key);
    }

    private async change(apply: (store: IndexedDbObjectStore) => unknown): Promise<void> {
        const transaction = (await this.database()).transaction(DOCUMENTS_STORE, READ_WRITE);
        const completed = completionOf(transaction);
        apply(transaction.objectStore(DOCUMENTS_STORE));
        await completed;
    }

    private database(): Promise<IndexedDbDatabase> {
        this._database ??= openDatabase(this._factory, this._name);
        return this._database;
    }
}
