import type * as Fs from "fs";
import type * as Os from "os";
import {afterEach, beforeEach, describe, expect, test} from "../testing/harness";
import {joinPath} from "../platform/paths";
import {FileSaveDataStore} from "./fileSaveDataStore";
import {SAME_MACHINE_START_MS, saveDataProcessesOf} from "./saveDataProcesses";
import type {SaveDataProcesses} from "./saveDataProcesses";

const fs = require("fs") as typeof Fs;
const os = require("os") as typeof Os;

const TEMP_PREFIX = "jsengine-save-test-";
const NESTED_FOLDER = "Swarm/save";
const REMOVE_TREE = {recursive: true, force: true} as const;

const FIRST_PID = 100;
const SECOND_PID = 200;
const NOW_MS = 1_000_000_000;
const UPTIME_SECONDS = 5_000;
const REBOOTED_UPTIME_SECONDS = 60;

class Machine {
    public readonly running = new Set([FIRST_PID, SECOND_PID]);
    public uptimeSeconds = UPTIME_SECONDS;
    public refusal = "ESRCH";
    public nowMs = NOW_MS;

    public program(pid: number): SaveDataProcesses {
        const kill = (asked: number): void => {
            if (!this.running.has(asked)) throw Object.assign(new Error(this.refusal), {code: this.refusal});
        };
        return saveDataProcessesOf({pid, kill}, {uptime: () => this.uptimeSeconds}, () => this.nowMs);
    }
}

const ALONE = new Machine().program(FIRST_PID);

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
        const store = new FileSaveDataStore(fs, folder, ALONE);
        expect((await store.readAll()).size).toBe(0);
        await store.write("unlocks", "[1]");
        expect(fs.readFileSync(joinPath(folder, "unlocks.json"), "utf8")).toBe("[1]");
        expect(fs.readdirSync(folder)).toEqual(["unlocks.json"]);
    });

    test("readAll returns every key's text and skips pending writes, other files and unsafe names", async () => {
        const store = new FileSaveDataStore(fs, root, ALONE);
        await store.write("highScores", "{\"a\":1}");
        await store.write("unlocks", "[]");
        fs.writeFileSync(joinPath(root, "unlocks.json.pending"), "half");
        fs.writeFileSync(joinPath(root, "notes.txt"), "not a save");
        fs.writeFileSync(joinPath(root, "bad key.json"), "{}");
        expect([...(await store.readAll()).entries()].sort()).toEqual([["highScores", "{\"a\":1}"], ["unlocks", "[]"]]);
    });

    test("a write replaces the whole document and remove deletes it, even when already gone", async () => {
        const store = new FileSaveDataStore(fs, root, ALONE);
        await store.write("unlocks", "first, longer text");
        await store.write("unlocks", "second");
        expect((await store.readAll()).get("unlocks")).toBe("second");
        await store.remove("unlocks");
        await store.remove("unlocks");
        expect((await store.readAll()).has("unlocks")).toBe(false);
    });

    function programs(machine: Machine): readonly [FileSaveDataStore, FileSaveDataStore] {
        return [new FileSaveDataStore(fs, root, machine.program(FIRST_PID)), new FileSaveDataStore(fs, root, machine.program(SECOND_PID))];
    }

    test("one running program holds a document until it removes it; the mark is no document", async () => {
        const [first, second] = programs(new Machine());
        expect([await first.hold("unlocks"), await first.hold("unlocks"), await second.hold("unlocks"), await second.hold("scores")]).toEqual([true, true, false, true]);
        await first.write("unlocks", "[]");
        expect([...(await second.readAll()).keys()]).toEqual(["unlocks"]);
        await first.remove("unlocks");
        await second.remove("scores");
        expect(fs.readdirSync(root)).toEqual([]);
        expect(await second.hold("unlocks")).toBe(true);
    });

    test("a program that ended no longer holds, one of another user does", async () => {
        const machine = new Machine(), [first, second] = programs(machine);
        await first.hold("unlocks");
        machine.running.delete(FIRST_PID);
        machine.refusal = "EPERM";
        expect(await second.hold("unlocks")).toBe(false);
        machine.refusal = "ESRCH";
        expect(await second.hold("unlocks")).toBe(true);
    });

    test("after the machine started again another program with the same number holds nothing; a clock set a little differently changes nothing", async () => {
        const machine = new Machine(), [first, second] = programs(machine);
        await first.hold("unlocks");
        machine.nowMs += SAME_MACHINE_START_MS - 1;
        expect(await second.hold("unlocks")).toBe(false);
        machine.uptimeSeconds = REBOOTED_UPTIME_SECONDS;
        expect(await second.hold("unlocks")).toBe(true);
    });

    test("an unreadable mark holds nothing", async () => {
        const [, second] = programs(new Machine());
        fs.writeFileSync(joinPath(root, "unlocks.holder"), "half");
        expect(await second.hold("unlocks")).toBe(true);
    });
});
