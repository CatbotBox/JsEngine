import type {
    IndexedDbDatabase,
    IndexedDbFactory,
    IndexedDbObjectStore,
    IndexedDbRequest,
    IndexedDbRequestEvent,
    IndexedDbTransaction,
    IndexedDbTransactionEvent,
    IndexedDbTransactionMode,
} from "./indexedDbSaveDataStore";

export const IndexedDbFakeFailure = {
    None: "none",
    Open: "open",
    Blocked: "blocked",
    Writes: "writes",
} as const;

export type IndexedDbFakeFailure = typeof IndexedDbFakeFailure[keyof typeof IndexedDbFakeFailure];

const NEXT_TASK_MS = 0;
const READ_WRITE: IndexedDbTransactionMode = "readwrite";

class Listeners<T extends string> {
    private readonly byType = new Map<T, (() => void)[]>();

    public add(type: T, listener: () => void): void {
        this.byType.set(type, [...(this.byType.get(type) ?? []), listener]);
    }

    public fire(type: T): void {
        for (const listener of this.byType.get(type) ?? []) listener();
    }
}

class FakeRequest<T> implements IndexedDbRequest<T> {
    public result!: T;
    public error: unknown = null;
    public readonly listeners = new Listeners<IndexedDbRequestEvent>();

    public addEventListener(type: IndexedDbRequestEvent, listener: () => void): void {
        this.listeners.add(type, listener);
    }

    public succeedLater(result: () => T): this {
        queueMicrotask(() => {
            this.result = result();
            this.listeners.fire("success");
        });
        return this;
    }
}

class FakeTransaction implements IndexedDbTransaction {
    public error: unknown = null;
    private readonly listeners = new Listeners<IndexedDbTransactionEvent>();

    public constructor(private readonly documents: Map<string, unknown>, private readonly failing: boolean) {
        setTimeout(() => this.finish(), NEXT_TASK_MS);
    }

    public addEventListener(type: IndexedDbTransactionEvent, listener: () => void): void {
        this.listeners.add(type, listener);
    }

    public objectStore(): IndexedDbObjectStore {
        const documents = this.documents, failing = this.failing;
        return {
            getAll: () => new FakeRequest<unknown[]>().succeedLater(() => [...documents.values()]),
            getAllKeys: () => new FakeRequest<unknown[]>().succeedLater(() => [...documents.keys()]),
            put: (value: string, key: string) => {
                if (!failing) documents.set(key, value);
            },
            delete: (key: string) => {
                if (!failing) documents.delete(key);
            },
        };
    }

    private finish(): void {
        if (!this.failing) {
            this.listeners.fire("complete");
            return;
        }
        this.error = new Error("QuotaExceededError: the disk is full");
        this.listeners.fire("error");
        this.listeners.fire("abort");
    }
}

class FakeDatabase implements IndexedDbDatabase {
    public readonly stores = new Map<string, Map<string, unknown>>();
    public readonly objectStoreNames = {contains: (name: string) => this.stores.has(name)};
    public closed = false;

    public constructor(private readonly factory: IndexedDbFake) {
    }

    public createObjectStore(name: string): unknown {
        this.stores.set(name, new Map());
        return undefined;
    }

    public transaction(storeName: string, mode: IndexedDbTransactionMode): IndexedDbTransaction {
        const documents = this.stores.get(storeName);
        if (documents === undefined || this.closed) throw new Error(`no object store ${storeName}`);
        return new FakeTransaction(documents, mode === READ_WRITE && this.factory.failure === IndexedDbFakeFailure.Writes);
    }

    public addEventListener(): void {
    }

    public close(): void {
        this.closed = true;
    }
}

export class IndexedDbFake implements IndexedDbFactory {
    public readonly databases = new Map<string, FakeDatabase>();
    public failure: IndexedDbFakeFailure = IndexedDbFakeFailure.None;
    public opens = 0;

    public open(name: string): IndexedDbRequest<IndexedDbDatabase> {
        this.opens++;
        const request = new FakeRequest<IndexedDbDatabase>();
        setTimeout(() => this.answer(request, name), NEXT_TASK_MS);
        return request;
    }

    private answer(request: FakeRequest<IndexedDbDatabase>, name: string): void {
        if (this.failure === IndexedDbFakeFailure.Open || this.failure === IndexedDbFakeFailure.Blocked) {
            request.error = new Error("InvalidStateError: storage is disabled");
            request.listeners.fire(this.failure === IndexedDbFakeFailure.Open ? "error" : "blocked");
            return;
        }
        let database = this.databases.get(name);
        if (database === undefined) {
            database = new FakeDatabase(this);
            this.databases.set(name, database);
            request.result = database;
            request.listeners.fire("upgradeneeded");
        }
        request.result = database;
        request.listeners.fire("success");
    }
}
