import {World} from "../core/world";
import {SAVED_COUNT, SAVED_TEXT, savedRecord} from "../saveData/savedShapes";
import {capturedConsole} from "../testing/consoleCapture";
import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {failureOf} from "../testing/promises";
import {MemorySavedWorldStore} from "./memorySavedWorldStore";
import {openSavedWorld, SavedWorldPlace, savedWorldReady} from "./openSavedWorld";
import {savedCollection} from "./savedCollection";
import type {SavedWorld} from "./savedWorld";
import {savedWorldFormat} from "./savedWorldFormat";
import type {SavedWorldFormat} from "./savedWorldFormat";

const OLD_PLAYERS = savedCollection("players", savedRecord({gold: SAVED_COUNT}));
const PLAYERS = savedCollection("players", savedRecord({coins: SAVED_COUNT, title: SAVED_TEXT}));
const OLD = savedWorldFormat({game: "mine", collections: [OLD_PLAYERS]});
const NEW = savedWorldFormat({
    game: "mine", version: 3, collections: [PLAYERS], migrations: {
        1: records => {
            for (const key of records.keys("players")) records.set("players", key, {coins: records.get("players", key).gold});
        },
        2: records => {
            for (const key of records.keys("players")) records.set("players", key, {...records.get("players", key), title: "digger"});
        },
    },
});

async function openedOn(store: MemorySavedWorldStore, format: SavedWorldFormat): Promise<SavedWorld> {
    const world = new World({platform: new MemoryPlatform()});
    world.resources.insert(new SavedWorldPlace(store));
    openSavedWorld(world, format);
    return (await savedWorldReady(world))!;
}

async function oldWorld(): Promise<MemorySavedWorldStore> {
    const store = new MemorySavedWorldStore(), saved = await openedOn(store, OLD);
    saved.set(OLD_PLAYERS, "mia", {gold: 7});
    await saved.saveNow();
    saved.abandon();
    return store;
}

async function refusalOf(store: MemorySavedWorldStore, format: SavedWorldFormat): Promise<string> {
    const before = await store.load({game: "mine", version: 99});
    let refusal = "";
    const {errors} = await capturedConsole(async () => {
        refusal = await failureOf(openedOn(store, format));
    });
    expect(errors).toEqual([refusal]);
    expect(await store.load({game: "mine", version: 99})).toEqual(before);
    return refusal;
}

describe("openSavedWorld", () => {
    test("without a place the world is kept in memory, and a world without saved data is ready at once", async () => {
        const world = new World({platform: new MemoryPlatform()});
        expect(await savedWorldReady(world)).toBeUndefined();
        openSavedWorld(world, OLD);
        const saved = (await savedWorldReady(world))!;
        expect(saved.location).toBe("memory");
        openSavedWorld(world, OLD);
        expect(await savedWorldReady(world)).toBe(saved);
        expect(() => openSavedWorld(world, NEW)).toThrow("already has a saved world");
        world.stop();
    });

    test("old data goes through every migration and is saved in its new form", async () => {
        const store = await oldWorld();
        await capturedConsole(async () => {
            const saved = await openedOn(store, NEW);
            expect(saved.get(PLAYERS, "mia")).toEqual({coins: 7, title: "digger"});
            saved.abandon();
        });
        expect(await store.load(NEW)).toEqual({version: 3, records: [{collection: "players", key: "mia", text: `{"coins":7,"title":"digger"}`}]});
    });

    test("data that can't be used is refused and stays as it is", async () => {
        const store = await oldWorld();
        expect((await refusalOf(store, savedWorldFormat({game: "other", collections: [OLD_PLAYERS]}))).includes(`it holds a world of the game "mine", not of "other"`)).toBe(true);
        expect((await refusalOf(store, savedWorldFormat({game: "mine", collections: [PLAYERS]}))).includes(`players "mia".coins is not a whole number`)).toBe(true);
        expect((await refusalOf(store, savedWorldFormat({game: "mine", collections: []}))).includes(`the game knows no saved collection "players"`)).toBe(true);
        expect((await refusalOf(store, savedWorldFormat({game: "mine", version: 2, collections: [PLAYERS]}))).includes("no migration from version 1")).toBe(true);
        const broken = savedWorldFormat({game: "mine", version: 2, collections: [PLAYERS], migrations: {1: () => {
            throw new Error("no gold");
        }}});
        expect((await refusalOf(store, broken)).includes("the migration from version 1 to version 2 failed: no gold")).toBe(true);
    });

    test("data of a newer version is refused", async () => {
        const store = await oldWorld();
        await store.save({version: 4, changes: []});
        expect((await refusalOf(store, NEW)).includes("saved by a newer version of the game (its data has version 4, this program knows versions up to 3)")).toBe(true);
    });
});
