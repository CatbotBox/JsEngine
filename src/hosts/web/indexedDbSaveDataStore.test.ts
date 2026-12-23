import {describe, expect, test} from "../../engine/testing/harness";
import {capturedConsole} from "../../engine/testing/consoleCapture";
import {SaveData} from "../../engine/saveData";
import type {SaveDocument} from "../../engine/saveData";
import {IndexedDbSaveDataStore, indexedDbSaveDataName} from "./indexedDbSaveDataStore";
import {IndexedDbFake, IndexedDbFakeFailure} from "./indexedDbTestFixtures";

const DATABASE = indexedDbSaveDataName("Swarm");
const DOCUMENTS_STORE = "documents";
const UNLOCKS: SaveDocument<string[]> = {
    key: "unlocks",
    version: 1,
    fallback: () => [],
    read: data => Array.isArray(data) ? data.map(String) : undefined,
};

describe("IndexedDbSaveDataStore", () => {
    test("the first read creates the database and its documents store, empty, and later calls reuse one connection", async () => {
        const factory = new IndexedDbFake();
        const store = new IndexedDbSaveDataStore(factory, DATABASE);
        expect((await store.readAll()).size).toBe(0);
        expect(factory.databases.get(DATABASE)?.objectStoreNames.contains(DOCUMENTS_STORE)).toBe(true);
        await store.write("unlocks", "[]");
        await store.readAll();
        expect(factory.opens).toBe(1);
    });

    test("writes and removes reach the database, and a new connection reads them back", async () => {
        const factory = new IndexedDbFake();
        const store = new IndexedDbSaveDataStore(factory, DATABASE);
        await store.write("unlocks", "[\"BULWARK\"]");
        await store.write("highScores", "{}");
        await store.remove("highScores");
        const reopened = new IndexedDbSaveDataStore(factory, DATABASE);
        expect([...(await reopened.readAll()).entries()]).toEqual([["unlocks", "[\"BULWARK\"]"]]);
    });

    test("values that are not text and keys that are not save keys are skipped", async () => {
        const factory = new IndexedDbFake();
        const store = new IndexedDbSaveDataStore(factory, DATABASE);
        await store.readAll();
        const documents = factory.databases.get(DATABASE)!.stores.get(DOCUMENTS_STORE)!;
        documents.set("unlocks", 42);
        documents.set("../escape", "{}");
        documents.set("runOptions", "{}");
        expect([...(await store.readAll()).entries()]).toEqual([["runOptions", "{}"]]);
    });

    test("SaveData survives reopening the same database, as a page reload would", async () => {
        const factory = new IndexedDbFake();
        const first = await SaveData.open(new IndexedDbSaveDataStore(factory, DATABASE));
        first.save(UNLOCKS, ["STRIKER"]);
        await first.flush();
        const second = await SaveData.open(new IndexedDbSaveDataStore(factory, DATABASE));
        expect(second.load(UNLOCKS)).toEqual(["STRIKER"]);
    });

    test("a database that cannot open, or is blocked by another tab, leaves SaveData in memory with one warning", async () => {
        for (const failure of [IndexedDbFakeFailure.Open, IndexedDbFakeFailure.Blocked]) {
            const factory = new IndexedDbFake();
            factory.failure = failure;
            const {warnings} = await capturedConsole(async () => {
                const saveData = await SaveData.open(new IndexedDbSaveDataStore(factory, DATABASE));
                saveData.save(UNLOCKS, ["BULWARK"]);
                expect([saveData.failure === undefined, saveData.load(UNLOCKS)]).toEqual([false, ["BULWARK"]]);
            });
            expect(warnings.length).toBe(1);
        }
    });

    test("a full disk aborts the write, warns once and keeps progress in memory", async () => {
        const factory = new IndexedDbFake();
        const saveData = await SaveData.open(new IndexedDbSaveDataStore(factory, DATABASE));
        factory.failure = IndexedDbFakeFailure.Writes;
        const {warnings} = await capturedConsole(async () => {
            saveData.save(UNLOCKS, ["BULWARK"]);
            saveData.save(UNLOCKS, ["BULWARK", "STRIKER"]);
            await saveData.flush();
        });
        expect(warnings.length === 1 && warnings[0].includes("disk is full")).toBe(true);
        expect(saveData.load(UNLOCKS)).toEqual(["BULWARK", "STRIKER"]);
        expect(factory.databases.get(DATABASE)?.stores.get(DOCUMENTS_STORE)?.size).toBe(0);
    });
});
