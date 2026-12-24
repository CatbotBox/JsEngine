import {Resource} from "../core/resource";
import type {World} from "../core/world";
import {MemorySaveDataStore} from "./memorySaveDataStore";
import {requireSaveDataKey} from "./saveDataKeys";
import type {SaveDataStore, SaveDataTexts} from "./saveDataStore";
import {saveDocumentText, savedEnvelopeOf} from "./saveDocument";
import type {SaveDocument} from "./saveDocument";
import {errorText} from "../debugging/errorText";

export const SAVE_DATA_OPEN_TIMEOUT_MS = 5000;

const NO_TEXTS: SaveDataTexts = new Map();
const HELD = true;
const READ_ACTION = "read from";
const WRITE_ACTION = "written to";
const NOT_A_SAVE_DOCUMENT = "not a jsengine save document";

async function readWithin(store: SaveDataStore, timeoutMs: number): Promise<SaveDataTexts> {
    const reading = Promise.resolve().then(() => store.readAll());
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`no answer within ${timeoutMs} ms`)), timeoutMs);
    });
    try {
        return await Promise.race([reading, timeout]);
    } finally {
        clearTimeout(timer);
    }
}

export function saveDataOf(world: World): SaveData {
    return world.resources.getOrCreate(SaveData);
}

export class SaveData extends Resource {
    private readonly _openedStore: SaveDataStore;
    private readonly _texts: Map<string, string>;
    private readonly _unreadableKeys = new Set<string>();
    private _store: SaveDataStore | undefined;
    private _failure: string | undefined;
    private _writes: Promise<void> = Promise.resolve();

    public constructor(store: SaveDataStore = new MemorySaveDataStore(), texts: SaveDataTexts = NO_TEXTS) {
        super();
        this._openedStore = store;
        this._store = store;
        this._texts = new Map(texts);
    }

    public static async open(store: SaveDataStore, timeoutMs: number = SAVE_DATA_OPEN_TIMEOUT_MS): Promise<SaveData> {
        try {
            return new SaveData(store, await readWithin(store, timeoutMs));
        } catch (error) {
            const saveData = new SaveData(store);
            saveData.keepInMemory(error, READ_ACTION);
            return saveData;
        }
    }

    public get location(): string {
        return this._openedStore.location;
    }

    public get failure(): string | undefined {
        return this._failure;
    }

    public load<T>(document: SaveDocument<T>): T {
        const key = requireSaveDataKey(document.key);
        const text = this._texts.get(key);
        if (text === undefined) return document.fallback();
        const envelope = savedEnvelopeOf(text);
        if (envelope === undefined) return this.unreadable(document, NOT_A_SAVE_DOCUMENT);
        let value: T | undefined;
        try {
            value = document.read(envelope.data, envelope.version);
        } catch (error) {
            return this.unreadable(document, errorText(error));
        }
        return value === undefined ? this.unreadable(document, `its version ${envelope.version} data does not fit`) : value;
    }

    public save<T>(document: SaveDocument<T>, value: T): void {
        const key = requireSaveDataKey(document.key);
        const text = saveDocumentText(document.version, document.write === undefined ? value : document.write(value));
        this._texts.set(key, text);
        this.queue(store => store.write(key, text));
    }

    public remove(document: SaveDocument<unknown>): void {
        const key = requireSaveDataKey(document.key);
        this._texts.delete(key);
        this.queue(store => store.remove(key));
    }

    public hold(document: SaveDocument<unknown>): Promise<boolean> {
        const key = requireSaveDataKey(document.key), store = this._store;
        return store === undefined ? Promise.resolve(HELD) : store.hold(key);
    }

    public keys(): readonly string[] {
        return [...this._texts.keys()];
    }

    public async reread(): Promise<void> {
        let writes: Promise<void>, texts: SaveDataTexts;
        do {
            writes = this._writes;
            await writes;
            if (this._store === undefined) return;
            texts = await readWithin(this._store, SAVE_DATA_OPEN_TIMEOUT_MS);
        } while (writes !== this._writes);
        this._texts.clear();
        for (const [key, text] of texts) this._texts.set(key, text);
    }

    public flush(): Promise<void> {
        return this._writes;
    }

    private unreadable<T>(document: SaveDocument<T>, reason: string): T {
        if (!this._unreadableKeys.has(document.key)) {
            this._unreadableKeys.add(document.key);
            console.warn(`Save data "${document.key}" in ${this.location} is unreadable (${reason}); using its defaults`);
        }
        return document.fallback();
    }

    private queue(change: (store: SaveDataStore) => Promise<void>): void {
        const store = this._store;
        if (store === undefined) return;
        this._writes = this._writes
            .then(() => this._store === store ? change(store) : undefined)
            .catch(error => this.keepInMemory(error, WRITE_ACTION));
    }

    private keepInMemory(error: unknown, action: string): void {
        if (this._store === undefined) return;
        this._store = undefined;
        this._failure = errorText(error);
        console.warn(`Save data could not be ${action} ${this.location} (${this._failure}); progress is kept in memory until the game closes`);
    }
}
