import {describe, expect, test} from "../testing/harness";
import {capturedConsole} from "../testing/consoleCapture";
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

const SCORES: SaveDocument<Scores> = {
    key: SCORES_KEY,
    version: CURRENT_VERSION,
    fallback: () => NO_SCORE,
    read(data, storedVersion) {
        if (storedVersion === OLD_VERSION && typeof data === "number") return {best: data};
        return isScores(data) ? data : undefined;
    },
};
const THROWING: SaveDocument<Scores> = {...SCORES, read: () => {
    throw new Error("the game could not read it");
}};

class FailingStore implements SaveDataStore {
    public readonly location = "a broken disk";
    public writes = 0;

    public constructor(public readonly readAll: () => Promise<SaveDataTexts>) {
    }

    public write(): Promise<void> {
        this.writes++;
        return Promise.reject(new Error("disk full"));
    }

    public remove(): Promise<void> {
        return this.write();
    }

    public async hold(): Promise<boolean> {
        return false;
    }
}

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
        const saveData = await SaveData.open(new MemorySaveDataStore([[SCORES_KEY, saveDocumentText(OLD_VERSION, 75)]]));
        expect(saveData.load(SCORES)).toEqual({best: 75});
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
            const {warnings} = await capturedConsole(async () => {
                expect(saveData.load(SCORES)).toBe(NO_SCORE);
                expect(saveData.load(SCORES)).toBe(NO_SCORE);
            });
            expect(warnings.length).toBe(1);
            expect(warnings[0].includes(`"${SCORES_KEY}"`) && warnings[0].includes("unreadable")).toBe(true);
        }
        const throwing = await SaveData.open(new MemorySaveDataStore([[SCORES_KEY, saveDocumentText(CURRENT_VERSION, {best: 1})]]));
        const {warnings} = await capturedConsole(async () => {
            expect(throwing.load(THROWING)).toBe(NO_SCORE);
        });
        expect(warnings.length === 1 && warnings[0].includes("the game could not read it")).toBe(true);
    });

    const unreadable: readonly {readonly store: string, readonly readAll: () => Promise<SaveDataTexts>, readonly failure: string}[] = [
        {store: "an unreadable store", readAll: () => Promise.reject(new Error("disk unreadable")), failure: "disk unreadable"},
        {store: "a store that throws at once", readAll: () => {
            throw new Error("thrown at once");
        }, failure: "thrown at once"},
        {store: "a store that never answers", readAll: () => new Promise(() => undefined), failure: `no answer within ${SHORT_TIMEOUT_MS} ms`},
    ];
    for (const {store, readAll, failure} of unreadable) {
        test(`${store} opens empty in memory with one warning, and saves still read back`, async () => {
            const failing = new FailingStore(readAll);
            const {warnings} = await capturedConsole(async () => {
                const saveData = await SaveData.open(failing, SHORT_TIMEOUT_MS);
                saveData.save(SCORES, {best: 4});
                await saveData.flush();
                expect([saveData.failure, saveData.load(SCORES), failing.writes]).toEqual([failure, {best: 4}, 0]);
            });
            expect(warnings).toEqual([`Save data could not be read from a broken disk (${failure}); progress is kept in memory until the game closes`]);
        });
    }

    test("a failing write warns once and stops writing to the store, keeping later saves in memory", async () => {
        const store = new FailingStore(() => Promise.resolve(new Map()));
        const saveData = await SaveData.open(store);
        const {warnings} = await capturedConsole(async () => {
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

    test("keys must be file and URL safe", () => {
        const saveData = new SaveData();
        expect(() => saveData.load({...SCORES, key: "../escape"})).toThrow("not a save data key");
        expect(() => saveData.save({...SCORES, key: ""}, NO_SCORE)).toThrow("not a save data key");
        expect(() => saveData.save({...SCORES, version: 0}, NO_SCORE)).toThrow("version");
    });

    test("rereading takes what another running copy saved or removed since, and keeps a save made meanwhile", async () => {
        const store = new MemorySaveDataStore([[SCORES_KEY, saveDocumentText(CURRENT_VERSION, {best: 1})]]);
        const saveData = await SaveData.open(store), other = await SaveData.open(store);
        other.save({...SCORES, key: "other"}, {best: 2});
        other.remove(SCORES);
        await other.flush();
        expect(saveData.keys()).toEqual([SCORES_KEY]);
        await saveData.reread();
        expect([saveData.keys(), saveData.load(SCORES)]).toEqual([["other"], NO_SCORE]);
        const rereading = saveData.reread();
        saveData.save(SCORES, {best: 3});
        await rereading;
        expect([[...saveData.keys()].sort(), saveData.load(SCORES)]).toEqual([["other", SCORES_KEY].sort(), {best: 3}]);
    });

    test("holding asks the store, and is granted once saves only live in memory", async () => {
        const failing = new FailingStore(async () => new Map());
        const saveData = await SaveData.open(failing);
        expect(await saveData.hold(SCORES)).toBe(false);
        await capturedConsole(async () => {
            saveData.save(SCORES, {best: 1});
            await saveData.flush();
        });
        expect(await saveData.hold(SCORES)).toBe(true);
    });
});
