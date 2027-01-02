import type {RecordChange, StoredRecord} from "./savedWorldStore";

const NO_KEYS: readonly string[] = [];

export class UnmigratedRecords {
    private readonly _texts = new Map<string, Map<string, string>>();
    private readonly _changed = new Map<string, Set<string>>();

    public constructor(records: readonly StoredRecord[]) {
        for (const {collection, key, text} of records) this.textsOf(collection).set(key, text);
    }

    public keys(collection: string): readonly string[] {
        return [...this._texts.get(collection)?.keys() ?? NO_KEYS];
    }

    public get(collection: string, key: string): any {
        const text = this._texts.get(collection)?.get(key);
        return text === undefined ? undefined : JSON.parse(text);
    }

    public set(collection: string, key: string, data: unknown): void {
        this.textsOf(collection).set(key, JSON.stringify(data));
        this.noteChanged(collection, key);
    }

    public remove(collection: string, key: string): void {
        this.textsOf(collection).delete(key);
        this.noteChanged(collection, key);
    }

    public changes(): readonly RecordChange[] {
        return [...this._changed].flatMap(([collection, keys]) => [...keys].map(key => ({collection, key, textOrNoneWhenRemoved: this.textsOf(collection).get(key)})));
    }

    public records(): readonly StoredRecord[] {
        return [...this._texts].flatMap(([collection, texts]) => [...texts].map(([key, text]) => ({collection, key, text})));
    }

    private textsOf(collection: string): Map<string, string> {
        const known = this._texts.get(collection);
        if (known !== undefined) return known;
        const texts = new Map<string, string>();
        this._texts.set(collection, texts);
        return texts;
    }

    private noteChanged(collection: string, key: string): void {
        const keys = this._changed.get(collection) ?? new Set<string>();
        keys.add(key);
        this._changed.set(collection, keys);
    }
}
