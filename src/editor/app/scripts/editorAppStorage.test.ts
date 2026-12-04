import {describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {World} from "@jsengine/engine/core";
import {MemorySaveDataStore, SaveData} from "@jsengine/engine/saveData";
import {SNAP_STEPS_STORAGE_KEY} from "../../model/snapSteps";
import {EDITOR_STORAGE_DOCUMENT, editorAppStorageOf} from "./editorAppStorage";

const STEPS_TEXT = "{\"move2d\":2}";
const OTHER_KEY = "jsengine.editor.consoleToggles";

async function worldOver(store: MemorySaveDataStore): Promise<World> {
    const world = new World({platform: new MemoryPlatform()});
    world.resources.insert(await SaveData.open(store));
    return world;
}

describe("the editor app's storage (editor preferences kept in the app's save data)", () => {
    test("values written in one run are read back by the next run over the same save data", async () => {
        const store = new MemorySaveDataStore();
        const first = await worldOver(store);
        const storage = editorAppStorageOf(first);
        expect(storage.read(SNAP_STEPS_STORAGE_KEY)).toBe(null);
        storage.write(SNAP_STEPS_STORAGE_KEY, STEPS_TEXT);
        storage.write(OTHER_KEY, "{}");
        expect(editorAppStorageOf(first)).toBe(storage);
        await first.resources.get(SaveData).flush();
        const next = editorAppStorageOf(await worldOver(store));
        expect([next.read(SNAP_STEPS_STORAGE_KEY), next.read(OTHER_KEY)]).toEqual([STEPS_TEXT, "{}"]);
        expect([...store.texts.keys()]).toEqual([EDITOR_STORAGE_DOCUMENT.key]);
    });

    test("names that only exist on objects read as missing, and unreadable save data starts empty", async () => {
        const store = new MemorySaveDataStore([[EDITOR_STORAGE_DOCUMENT.key, "{\"format\":\"jsengine-save\",\"version\":1,\"data\":[1,2]}"]]);
        const storage = editorAppStorageOf(await worldOver(store));
        expect([storage.read("toString"), storage.read(SNAP_STEPS_STORAGE_KEY)]).toEqual([null, null]);
    });

    test("without opened save data the storage still works, in memory", () => {
        const storage = editorAppStorageOf(new World({platform: new MemoryPlatform()}));
        storage.write(SNAP_STEPS_STORAGE_KEY, STEPS_TEXT);
        expect(storage.read(SNAP_STEPS_STORAGE_KEY)).toBe(STEPS_TEXT);
    });
});
