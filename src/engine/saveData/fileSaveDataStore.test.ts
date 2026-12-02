import type * as Fs from "fs";
import type * as Os from "os";
import {afterEach, beforeEach, describe, expect, test} from "../testing/harness";
import {joinPath} from "../platform/paths";
import {FileSaveDataStore} from "./fileSaveDataStore";
import {SaveData} from "./saveData";
import type {SaveDocument} from "./saveDocument";

const fs = require("fs") as typeof Fs;
const os = require("os") as typeof Os;

const TEMP_PREFIX = "jsengine-save-test-";
const NESTED_FOLDER = "Swarm/save";
const REMOVE_TREE = {recursive: true, force: true} as const;
const UNLOCKS: SaveDocument<string[]> = {
    key: "unlocks",
    version: 1,
    fallback: () => [],
    read: data => Array.isArray(data) && data.every(name => typeof name === "string") ? data : undefined,
};

let root = "";

describe("FileSaveDataStore", () => {
    beforeEach(() => {
        root = fs.mkdtempSync(joinPath(os.tmpdir(), TEMP_PREFIX));
    });

    afterEach(() => {
        fs.rmSync(root, REMOVE_TREE);
    });

    test("a folder that does not exist yet reads as empty and is created by the first write", async () => {
        const folder = joinPath(root, NESTED_FOLDER);
        const store = new FileSaveDataStore(fs, folder);
        expect((await store.readAll()).size).toBe(0);
        await store.write("unlocks", "[1]");
        expect(fs.readFileSync(joinPath(folder, "unlocks.json"), "utf8")).toBe("[1]");
        expect(fs.readdirSync(folder)).toEqual(["unlocks.json"]);
    });

    test("readAll returns every key's text and skips pending writes, other files and unsafe names", async () => {
        const store = new FileSaveDataStore(fs, root);
        await store.write("highScores", "{\"a\":1}");
        await store.write("unlocks", "[]");
        fs.writeFileSync(joinPath(root, "unlocks.json.pending"), "half");
        fs.writeFileSync(joinPath(root, "notes.txt"), "not a save");
        fs.writeFileSync(joinPath(root, "bad key.json"), "{}");
        expect([...(await store.readAll()).entries()].sort()).toEqual([["highScores", "{\"a\":1}"], ["unlocks", "[]"]]);
    });

    test("a write replaces the whole document and remove deletes it, even when already gone", async () => {
        const store = new FileSaveDataStore(fs, root);
        await store.write("unlocks", "first, longer text");
        await store.write("unlocks", "second");
        expect((await store.readAll()).get("unlocks")).toBe("second");
        await store.remove("unlocks");
        await store.remove("unlocks");
        expect((await store.readAll()).has("unlocks")).toBe(false);
    });

    test("SaveData over a folder survives reopening, as a game restart would", async () => {
        const first = await SaveData.open(new FileSaveDataStore(fs, root));
        first.save(UNLOCKS, ["BULWARK"]);
        await first.flush();
        const second = await SaveData.open(new FileSaveDataStore(fs, root));
        expect(second.load(UNLOCKS)).toEqual(["BULWARK"]);
    });
});
