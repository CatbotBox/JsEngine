import {describe, expect, test} from "../testing/harness";
import {consoleOverride} from "../debugging/consoleOverride";
import {originalConsole} from "../debugging/originalConsole";
import {MemorySaveDataStore} from "./memorySaveDataStore";
import {SaveData} from "./saveData";
import type {SaveDataStore, SaveDataTexts} from "./saveDataStore";
import {saveDocumentText} from "./saveDocument";
import type {SaveDocument} from "./saveDocument";

interface Scores {
    readonly best: number;
}

const CURRENT_VERSION = 2;
const OLD_VERSION = 1;
const SCORES_KEY = "scores";
const NO_SCORE: Scores = {best: 0};
const SHORT_TIMEOUT_MS = 20;

function isScores(data: unknown): data is Scores {
    return typeof data === "object" && data !== null && typeof (data as Partial<Scores>).best === "number";
}

const readVersions: number[] = [];
const SCORES: SaveDocument<Scores> = {
    key: SCORES_KEY,
    version: CURRENT_VERSION,
    fallback: () => NO_SCORE,
    read(data, storedVersion) {
        readVersions.push(storedVersion);
        if (storedVersion === OLD_VERSION && typeof data === "number") return {best: data};
        return isScores(data) ? data : undefined;
    },
};
const THROWING: SaveDocument<Scores> = {...SCORES, read: () => {
    throw new Error("the game could not read it");
}};

function ignore(): void {
}

async function warningsOf(run: () => Promise<void>): Promise<string[]> {
    const warnings: string[] = [], methods: Record<string, (...args: unknown[]) => void> = {};
    for (const key in originalConsole) methods[key] = ignore;
    methods.warn = (...args: unknown[]) => warnings.push(args.map(String).join(" "));
    const recorder = methods as unknown as Console;
    consoleOverride.removeConsoleEventListener(originalConsole);
    consoleOverride.addConsoleEventListener(recorder);
    try {
        await run();
    } finally {
        consoleOverride.removeConsoleEventListener(recorder);
        consoleOverride.addConsoleEventListener(originalConsole);
    }
    return warnings;
}

class FailingStore implements SaveDataStore {
    public readonly location = "a broken disk";
    public writes = 0;

    public constructor(private readonly failsReads: boolean) {
    }

    public readAll(): Promise<SaveDataTexts> {
        return this.failsReads ? Promise.reject(new Error("disk unreadable")) : Promise.resolve(new Map());
    }

    public write(): Promise<void> {
        this.writes++;
        return Promise.reject(new Error("disk full"));
    }

    public remove(): Promise<void> {
        return this.write();
    }
}

const FAILS_READS = true;
const READS_FINE = false;

describe("SaveData", () => {
    test("a missing document loads its fallback, and a saved one reads back at once and reaches the store after flush", async () => {
        const store = new MemorySaveDataStore();
        const saveData = await SaveData.open(store);
        expect(saveData.load(SCORES)).toBe(NO_SCORE);
        saveData.save(SCORES, {best: 120});
        expect(saveData.load(SCORES)).toEqual({best: 120});
        await saveData.flush();
        expect(store.texts.get(SCORES_KEY)).toBe(saveDocumentText(CURRENT_VERSION, {best: 120}));
        const reopened = await SaveData.open(store);
        expect(reopened.load(SCORES)).toEqual({best: 120});
        expect(reopened.failure).toBeUndefined();
    });

    test("the stored version reaches the document's reader, so an older format can be migrated", async () => {
        readVersions.length = 0;
        const saveData = await SaveData.open(new MemorySaveDataStore([[SCORES_KEY, saveDocumentText(OLD_VERSION, 75)]]));
        expect(saveData.load(SCORES)).toEqual({best: 75});
        expect(readVersions).toEqual([OLD_VERSION]);
    });

    test("a document's writer turns its value into the saved data, which its reader turns back", async () => {
        const store = new MemorySaveDataStore();
        const names: SaveDocument<Set<string>> = {
            key: "names",
            version: 1,
            fallback: () => new Set(),
            read: data => Array.isArray(data) ? new Set(data.map(String)) : undefined,
            write: value => [...value].sort(),
        };
        const saveData = await SaveData.open(store);
        saveData.save(names, new Set(["b", "a"]));
        await saveData.flush();
        expect(store.texts.get("names")).toBe(saveDocumentText(1, ["a", "b"]));
        expect([...(await SaveData.open(store)).load(names)]).toEqual(["a", "b"]);
    });

    test("removing a document drops it from memory and from the store", async () => {
        const store = new MemorySaveDataStore([[SCORES_KEY, saveDocumentText(CURRENT_VERSION, {best: 9})]]);
        const saveData = await SaveData.open(store);
        saveData.remove(SCORES);
        expect(saveData.load(SCORES)).toBe(NO_SCORE);
        await saveData.flush();
        expect(store.texts.has(SCORES_KEY)).toBe(false);
    });

    test("corrupt text, a foreign document, unfitting data and a throwing reader all fall back with one warning per key", async () => {
        const corrupt = ["{not json", JSON.stringify({best: 3}), saveDocumentText(CURRENT_VERSION, "three")];
        for (const text of corrupt) {
            const saveData = await SaveData.open(new MemorySaveDataStore([[SCORES_KEY, text]]));
            const warnings = await warningsOf(async () => {
                expect(saveData.load(SCORES)).toBe(NO_SCORE);
                expect(saveData.load(SCORES)).toBe(NO_SCORE);
            });
            expect(warnings.length).toBe(1);
            expect(warnings[0].includes(`"${SCORES_KEY}"`) && warnings[0].includes("unreadable")).toBe(true);
        }
        const throwing = await SaveData.open(new MemorySaveDataStore([[SCORES_KEY, saveDocumentText(CURRENT_VERSION, {best: 1})]]));
        const warnings = await warningsOf(async () => {
            expect(throwing.load(THROWING)).toBe(NO_SCORE);
        });
        expect(warnings.length === 1 && warnings[0].includes("the game could not read it")).toBe(true);
    });

    test("an unreadable store opens empty in memory with one warning, and saves still read back", async () => {
        let saveData: SaveData | undefined;
        const warnings = await warningsOf(async () => {
            saveData = await SaveData.open(new FailingStore(FAILS_READS));
            saveData.save(SCORES, {best: 4});
            await saveData.flush();
        });
        expect(warnings.length === 1 && warnings[0].includes("a broken disk") && warnings[0].includes("disk unreadable")).toBe(true);
        expect(saveData?.failure).toBe("disk unreadable");
        expect(saveData?.load(SCORES)).toEqual({best: 4});
    });

    test("a failing write warns once and stops writing to the store, keeping later saves in memory", async () => {
        const store = new FailingStore(READS_FINE);
        const saveData = await SaveData.open(store);
        const warnings = await warningsOf(async () => {
            saveData.save(SCORES, {best: 1});
            saveData.save(SCORES, {best: 2});
            await saveData.flush();
            saveData.save(SCORES, {best: 3});
            saveData.remove(SCORES);
            saveData.save(SCORES, {best: 5});
            await saveData.flush();
        });
        expect(store.writes).toBe(1);
        expect(warnings.length === 1 && warnings[0].includes("disk full")).toBe(true);
        expect(saveData.load(SCORES)).toEqual({best: 5});
    });

    test("a store that never answers opens in memory after the timeout", async () => {
        const silent: SaveDataStore = {location: "a hung drive", readAll: () => new Promise(ignore), write: () => Promise.resolve(), remove: () => Promise.resolve()};
        let saveData: SaveData | undefined;
        const warnings = await warningsOf(async () => {
            saveData = await SaveData.open(silent, SHORT_TIMEOUT_MS);
        });
        expect(saveData?.failure?.includes(`${SHORT_TIMEOUT_MS} ms`)).toBe(true);
        expect(warnings.length).toBe(1);
    });

    test("a store whose readAll throws synchronously still opens in memory", async () => {
        const throwing: SaveDataStore = {location: "a throwing store", readAll: () => {
            throw new Error("thrown at once");
        }, write: () => Promise.resolve(), remove: () => Promise.resolve()};
        let saveData: SaveData | undefined;
        await warningsOf(async () => {
            saveData = await SaveData.open(throwing);
        });
        expect(saveData?.failure).toBe("thrown at once");
    });

    test("the default SaveData is an empty in-memory store", () => {
        const saveData = new SaveData();
        expect(saveData.location).toBe("memory");
        expect(saveData.load(SCORES)).toBe(NO_SCORE);
    });

    test("keys must be file and URL safe", () => {
        const saveData = new SaveData();
        expect(() => saveData.load({...SCORES, key: "../escape"})).toThrow("not a save data key");
        expect(() => saveData.save({...SCORES, key: ""}, NO_SCORE)).toThrow("not a save data key");
        expect(() => saveData.save({...SCORES, version: 0}, NO_SCORE)).toThrow("version");
    });
});
