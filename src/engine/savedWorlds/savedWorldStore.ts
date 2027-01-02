export interface SavedWorldIdentity {
    readonly game: string;
    readonly version: number;
}

export interface StoredRecord {
    readonly collection: string;
    readonly key: string;
    readonly text: string;
}

export interface RecordChange {
    readonly collection: string;
    readonly key: string;
    readonly textOrNoneWhenRemoved: string | undefined;
}

export interface StoredWorld {
    readonly version: number;
    readonly records: readonly StoredRecord[];
}

export interface SavedBatch {
    readonly version: number;
    readonly changes: readonly RecordChange[];
}

export interface SavedWorldStore {
    readonly location: string;
    readonly problemOrNone: string | undefined;

    load(expected: SavedWorldIdentity): Promise<StoredWorld>;

    save(batch: SavedBatch): Promise<void>;

    close(): Promise<void>;
}

export function requireLoadableWorld(found: SavedWorldIdentity, expected: SavedWorldIdentity): void {
    if (found.game !== expected.game) throw new Error(`it holds a world of the game "${found.game}", not of "${expected.game}"`);
    if (found.version > expected.version) {
        throw new Error(`it was saved by a newer version of the game (its data has version ${found.version}, this program knows versions up to ${expected.version}); start the newer program`);
    }
}
