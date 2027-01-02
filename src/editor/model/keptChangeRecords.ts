import type {SaveData} from "../../engine/saveData/saveData";
import type {SaveDocument} from "../../engine/saveData/saveDocument";
import {projectFileVersionOf} from "../project/projectFileVersions";
import type {KeptChanges} from "./keptChanges";
import {isLibraryProjectKey} from "./libraryProjectKeys";

export type KeptFor = "nextOpening" | "reload";

export interface KeptRecord {
    readonly keptAtMs: number;
    readonly keptFor: KeptFor;
    readonly changes: KeptChanges;
}

export interface LeftRecord extends KeptRecord {
    readonly document: SaveDocument<KeptRecord | undefined>;
}

const FIRST_VERSION = 1;
const RECORD_KEY = "keptEdits";
const LIBRARY_RECORD_KEY = "libraryEdits";
const KEY_SEPARATOR = "-";
const PROJECT_DIGITS = 16;
const EDITOR_ID_BYTES = 8;
const HEX_RADIX = 16;
const HEX_DIGITS_PER_BYTE = 2;

function isKeptRecord(data: unknown): data is KeptRecord {
    if (typeof data !== "object" || data === null) return false;
    const {keptAtMs, changes} = data as Partial<KeptRecord>;
    return typeof keptAtMs === "number" && typeof changes === "object" && changes !== null
        && Array.isArray(changes.sceneTabs) && Array.isArray(changes.blueprints) && Array.isArray(changes.dataAssets) && Array.isArray(changes.code);
}

function recordDocument(key: string): SaveDocument<KeptRecord | undefined> {
    return {key, version: FIRST_VERSION, fallback: () => undefined, read: data => isKeptRecord(data) ? data : undefined};
}

function newEditorId(): string {
    return [...crypto.getRandomValues(new Uint8Array(EDITOR_ID_BYTES))].map(byte => byte.toString(HEX_RADIX).padStart(HEX_DIGITS_PER_BYTE, "0")).join("");
}

async function keyStartOf(projectKey: string): Promise<string> {
    const projectDigits = (await projectFileVersionOf(projectKey)).slice(0, PROJECT_DIGITS);
    return [isLibraryProjectKey(projectKey) ? LIBRARY_RECORD_KEY : RECORD_KEY, projectDigits, ""].join(KEY_SEPARATOR);
}

export class KeptChangeRecords {
    private readonly own: SaveDocument<KeptRecord | undefined>;
    private stored = false;

    public static async of(saveData: SaveData, projectKey: string): Promise<KeptChangeRecords> {
        return new KeptChangeRecords(saveData, await keyStartOf(projectKey));
    }

    public static async keysInLibrary(saveData: SaveData): Promise<readonly string[]> {
        await saveData.reread();
        return saveData.keys().filter(key => key.startsWith(LIBRARY_RECORD_KEY + KEY_SEPARATOR));
    }

    public static async forgetAllBut(saveData: SaveData, recordKeys: readonly string[], projectKeys: readonly string[]): Promise<void> {
        const keptStarts = await Promise.all(projectKeys.map(keyStartOf)), gone = recordKeys.filter(key => !keptStarts.some(start => key.startsWith(start)));
        for (const key of gone) saveData.remove(recordDocument(key));
        if (gone.length > 0) await saveData.flush();
    }

    private constructor(private readonly saveData: SaveData, private readonly keyStart: string) {
        this.own = recordDocument(keyStart + newEditorId());
    }

    public get failure(): string | undefined {
        return this.saveData.failure;
    }

    public async leftByEndedEditors(): Promise<LeftRecord[]> {
        await this.saveData.reread();
        const left: LeftRecord[] = [];
        for (const key of this.saveData.keys()) {
            if (!key.startsWith(this.keyStart)) continue;
            const document = recordDocument(key), record = this.saveData.load(document);
            if (record !== undefined && (record.keptFor === "reload" || await this.saveData.hold(document))) left.push({...record, document});
        }
        return left.sort((first, second) => second.keptAtMs - first.keptAtMs);
    }

    public async store(record: KeptRecord): Promise<void> {
        if (!this.stored) await this.saveData.hold(this.own);
        this.stored = true;
        this.saveData.save(this.own, record);
    }

    public clear(): void {
        if (this.stored) this.saveData.remove(this.own);
        this.stored = false;
    }

    public replace({document, ...record}: LeftRecord, changes: KeptChanges): void {
        this.saveData.save(document, {...record, keptFor: "nextOpening", changes});
    }

    public remove({document}: LeftRecord): void {
        this.saveData.remove(document);
    }

    public flush(): Promise<void> {
        return this.saveData.flush();
    }
}
