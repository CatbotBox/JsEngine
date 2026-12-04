import {Resource} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import {SaveData} from "@jsengine/engine/saveData";
import type {SaveDocument} from "@jsengine/engine/saveData";
import type {EditorStorage} from "../../model/editorStorage";

type StoredTexts = Readonly<Record<string, string>>;

const NO_TEXTS: StoredTexts = {};
const FIRST_VERSION = 1;

function isStoredTexts(data: unknown): data is StoredTexts {
    return typeof data === "object" && data !== null && !Array.isArray(data) && Object.values(data).every(value => typeof value === "string");
}

export const EDITOR_STORAGE_DOCUMENT: SaveDocument<StoredTexts> = {
    key: "editorStorage",
    version: FIRST_VERSION,
    fallback: () => NO_TEXTS,
    read: data => isStoredTexts(data) ? data : undefined,
};

export class SaveDataEditorStorage extends Resource implements EditorStorage {
    private _texts: Map<string, string> | undefined;

    public constructor(private readonly _saveData: SaveData) {
        super();
    }

    public read(key: string): string | null {
        return this.texts().get(key) ?? null;
    }

    public write(key: string, value: string): void {
        const texts = this.texts();
        if (texts.get(key) === value) return;
        texts.set(key, value);
        this._saveData.save(EDITOR_STORAGE_DOCUMENT, Object.fromEntries(texts));
    }

    private texts(): Map<string, string> {
        return this._texts ??= new Map(Object.entries(this._saveData.load(EDITOR_STORAGE_DOCUMENT)));
    }
}

export function editorAppStorageOf(world: World): EditorStorage {
    const resources = world.resources;
    return resources.tryGet(SaveDataEditorStorage) ?? resources.insert(new SaveDataEditorStorage(resources.getOrCreate(SaveData)));
}
