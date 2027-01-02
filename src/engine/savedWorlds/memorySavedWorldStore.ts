import {requireLoadableWorld} from "./savedWorldStore";
import type {SavedBatch, SavedWorldIdentity, SavedWorldStore, StoredRecord, StoredWorld} from "./savedWorldStore";

const MEMORY_LOCATION = "memory";

function placeOf(collection: string, key: string): string {
    return `${collection} ${key}`;
}

export class MemorySavedWorldStore implements SavedWorldStore {
    public readonly location = MEMORY_LOCATION;
    public readonly problemOrNone = undefined;
    private readonly _records = new Map<string, StoredRecord>();
    private _identity: SavedWorldIdentity | undefined;

    public async load(expected: SavedWorldIdentity): Promise<StoredWorld> {
        const identity = this._identity ??= expected;
        requireLoadableWorld(identity, expected);
        return {version: identity.version, records: [...this._records.values()]};
    }

    public async save({version, changes}: SavedBatch): Promise<void> {
        if (this._identity === undefined) throw new Error("a world has to be loaded before it is saved");
        this._identity = {game: this._identity.game, version};
        for (const {collection, key, textOrNoneWhenRemoved: text} of changes) {
            if (text === undefined) this._records.delete(placeOf(collection, key));
            else this._records.set(placeOf(collection, key), {collection, key, text});
        }
    }

    public async close(): Promise<void> {
    }
}
