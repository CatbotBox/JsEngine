import {requireRecordKey, savedTextOf, savedValueOf} from "./savedCollection";
import type {SavedCollection} from "./savedCollection";
import type {SavedWorldFormat} from "./savedWorldFormat";
import type {RecordChange, StoredRecord} from "./savedWorldStore";

export type FollowedValue<T> = () => T | undefined;

interface SavedEntry {
    readonly collection: SavedCollection<unknown>;
    readonly key: string;
    text: string | undefined;
    storedText: string | undefined;
}

interface SentEntry {
    readonly entry: SavedEntry;
    readonly text: string | undefined;
}

interface FollowedText {
    readonly entry: SavedEntry;
    readonly text: string;
}

export interface SentRecords {
    readonly changes: readonly RecordChange[];
    readonly entries: readonly SentEntry[];
}

export class SavedRecords {
    private readonly _entries: ReadonlyMap<string, Map<string, SavedEntry>>;
    private readonly _followed = new Map<SavedEntry, FollowedValue<unknown>>();
    private readonly _waiting = new Set<SavedEntry>();
    private _sent: SentRecords | undefined;

    public constructor(private readonly format: SavedWorldFormat, stored: readonly StoredRecord[]) {
        this._entries = new Map([...format.collections.keys()].map(name => [name, new Map<string, SavedEntry>()]));
        for (const {collection, key, text} of stored) {
            const known = format.collections.get(collection);
            if (known === undefined) throw new Error(`the game knows no saved collection "${collection}"; a migration has to remove or rename it`);
            savedValueOf(known, key, text);
            this.entriesOf(known).set(key, {collection: known, key, text, storedText: text});
        }
    }

    public get waitingCount(): number {
        return this._waiting.size;
    }

    public has(collection: SavedCollection<any>, key: string): boolean {
        return this.entriesOf(collection).get(key)?.text !== undefined;
    }

    public get<T>(collection: SavedCollection<T>, key: string): T | undefined {
        const text = this.entriesOf(collection).get(key)?.text;
        return text === undefined ? undefined : savedValueOf(collection, key, text);
    }

    public keys(collection: SavedCollection<any>): readonly string[] {
        return [...this.entriesOf(collection).values()].filter(({text}) => text !== undefined).map(({key}) => key);
    }

    public set<T>(collection: SavedCollection<T>, key: string, value: T): void {
        const text = savedTextOf(collection, key, value, this.entriesOf(collection).get(key)?.text);
        this.keepText(this.entryOf(collection, key), text);
    }

    public remove(collection: SavedCollection<any>, key: string): void {
        const entry = this.entriesOf(collection).get(key);
        if (entry === undefined) return;
        this._followed.delete(entry);
        this.keepText(entry, undefined);
    }

    public follow<T>(collection: SavedCollection<T>, key: string, read: FollowedValue<T>): void {
        this._followed.set(this.entryOf(collection, key), read);
    }

    public release(collection: SavedCollection<any>, key: string): void {
        const entry = this.entriesOf(collection).get(key), read = entry === undefined ? undefined : this._followed.get(entry);
        if (entry === undefined || read === undefined) return;
        const textOrNone = this.followedTextOf(entry, read);
        this._followed.delete(entry);
        this.keepText(entry, textOrNone ?? entry.text);
    }

    public collectFollowed(): void {
        const collected: FollowedText[] = [];
        for (const [entry, read] of this._followed) {
            const text = this.followedTextOf(entry, read);
            if (text !== undefined && text !== entry.text) collected.push({entry, text});
        }
        for (const {entry, text} of collected) this.keepText(entry, text);
    }

    public takeWaiting(): SentRecords {
        if (this._sent !== undefined) throw new Error("the last batch is still being saved");
        const entries = [...this._waiting].map(entry => ({entry, text: entry.text}));
        const changes = entries.map(({entry: {collection, key}, text}) => ({collection: collection.name, key, textOrNoneWhenRemoved: text}));
        this._sent = {changes, entries};
        return this._sent;
    }

    public settleSaved(): void {
        for (const {entry, text} of this._sent!.entries) {
            entry.storedText = text;
            this._waiting.add(entry);
        }
        this.settle();
    }

    public settleFailed(): void {
        this.settle();
    }

    public settleGone(): void {
        for (const entries of this._entries.values()) {
            for (const entry of entries.values()) {
                entry.storedText = undefined;
                this._waiting.add(entry);
            }
        }
        this.settle();
    }

    private settle(): void {
        this._sent = undefined;
        for (const entry of [...this._waiting]) this.sortIn(entry);
    }

    private followedTextOf({collection, key, text}: SavedEntry, read: FollowedValue<unknown>): string | undefined {
        const value = read();
        return value === undefined ? undefined : savedTextOf(collection, key, value, text);
    }

    private keepText(entry: SavedEntry, text: string | undefined): void {
        entry.text = text;
        if (this._sent === undefined) this.sortIn(entry);
        else this._waiting.add(entry);
    }

    private sortIn(entry: SavedEntry): void {
        if (entry.text === entry.storedText) this._waiting.delete(entry);
        else this._waiting.add(entry);
        if (entry.text === undefined && entry.storedText === undefined && !this._followed.has(entry)) this.forget(entry);
    }

    private forget(entry: SavedEntry): void {
        const entries = this.entriesOf(entry.collection);
        if (entries.get(entry.key) === entry) entries.delete(entry.key);
    }

    private entryOf<T>(collection: SavedCollection<T>, key: string): SavedEntry {
        const entries = this.entriesOf(collection), known = entries.get(requireRecordKey(collection, key));
        if (known !== undefined) return known;
        const entry: SavedEntry = {collection, key, text: undefined, storedText: undefined};
        entries.set(key, entry);
        return entry;
    }

    private entriesOf(collection: SavedCollection<any>): Map<string, SavedEntry> {
        if (this.format.collections.get(collection.name) !== collection) throw new Error(`The saved collection "${collection.name}" isn't listed in the format of "${this.format.game}"`);
        return this._entries.get(collection.name)!;
    }
}
