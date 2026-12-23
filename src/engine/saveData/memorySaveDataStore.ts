import type {SaveDataStore, SaveDataTexts} from "./saveDataStore";

const MEMORY_LOCATION = "memory";
const NO_TEXTS: readonly (readonly [string, string])[] = [];

export class MemorySaveDataStore implements SaveDataStore {
    public readonly location = MEMORY_LOCATION;
    private readonly _texts: Map<string, string>;

    public constructor(texts: Iterable<readonly [string, string]> = NO_TEXTS) {
        this._texts = new Map(texts);
    }

    public get texts(): SaveDataTexts {
        return this._texts;
    }

    public async readAll(): Promise<SaveDataTexts> {
        return new Map(this._texts);
    }

    public async write(key: string, text: string): Promise<void> {
        this._texts.set(key, text);
    }

    public async remove(key: string): Promise<void> {
        this._texts.delete(key);
    }

    public async hold(): Promise<boolean> {
        return true;
    }
}
