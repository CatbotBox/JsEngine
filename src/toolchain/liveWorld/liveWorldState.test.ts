import {existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync} from "fs";
import {tmpdir} from "os";
import {basename, dirname, join} from "path";
import {afterEach, beforeEach, describe, expect, test} from "../../engine/testing/harness";
import {
    claimLiveWorldRecord,
    isProcessAlive,
    liveWorldFiles,
    liveWorldRecordOf,
    liveWorldStateFolder,
    lookUpLiveWorld,
    readLiveWorldRecord,
    removeLiveWorldRecord,
    replaceLiveWorldRecord,
} from "./liveWorldState";
import type {RunningLiveWorld, StartingLiveWorld} from "./liveWorldState";

const PROJECT_FOLDER = join(tmpdir(), "games", "My Game");
const OTHER_PROJECT_FOLDER = join(tmpdir(), "games", "other");
const TEMPORARY_FOLDER = join(tmpdir(), "temporary");
const RUNTIME_FOLDER = join(tmpdir(), "runtime");
const USER_ID = 1000;
const NO_USER_ID = undefined;
const LIVE_PID = 4242;
const ENDED_PID = 4343;
const PORT = 51234;
const STARTED_AT_MS = 1_700_000_000_000;
const ALIVE = (pid: number): boolean => pid === LIVE_PID;

let stateFolder = "";

function starting(startId: string, pid: number = LIVE_PID): StartingLiveWorld {
    return {status: "starting", startId, pid, projectFolder: PROJECT_FOLDER, backend: "cells", scenePathOrNull: null};
}

function running(startId: string, pid: number = LIVE_PID): RunningLiveWorld {
    return {...starting(startId, pid), status: "running", port: PORT, token: "secret", startedAtMs: STARTED_AT_MS, scenePathOrNull: "scenes/main.scene.json"};
}

function statePath(): string {
    return liveWorldFiles(PROJECT_FOLDER, stateFolder).statePath;
}

beforeEach(() => {
    stateFolder = join(mkdtempSync(join(tmpdir(), "liveWorldState-")), "worlds");
});

afterEach(() => {
    rmSync(dirname(stateFolder), {recursive: true, force: true});
});

describe("live world state files", () => {
    test("the state folder is per user under XDG_RUNTIME_DIR when it is absolute, else under the temp folder", () => {
        expect(liveWorldStateFolder({XDG_RUNTIME_DIR: RUNTIME_FOLDER}, TEMPORARY_FOLDER, USER_ID)).toBe(join(RUNTIME_FOLDER, `jsengine-worlds-${USER_ID}`));
        expect(liveWorldStateFolder({XDG_RUNTIME_DIR: "relative"}, TEMPORARY_FOLDER, USER_ID)).toBe(join(TEMPORARY_FOLDER, `jsengine-worlds-${USER_ID}`));
        expect(liveWorldStateFolder({}, TEMPORARY_FOLDER, NO_USER_ID)).toBe(join(TEMPORARY_FOLDER, "jsengine-worlds"));
    });

    test("each project folder gets its own state and log file, named after the folder and a hash of its path", () => {
        const files = liveWorldFiles(PROJECT_FOLDER, stateFolder);
        expect(liveWorldFiles(join(PROJECT_FOLDER, "scenes", ".."), stateFolder)).toEqual(files);
        expect(liveWorldFiles(OTHER_PROJECT_FOLDER, stateFolder).statePath).not.toBe(files.statePath);
        expect(dirname(files.statePath)).toBe(stateFolder);
        expect(basename(files.statePath).startsWith("My_Game-")).toBe(true);
        expect([files.statePath.endsWith(".json"), files.logPath.endsWith(".log")]).toEqual([true, true]);
        expect(files.logPath.slice(0, -".log".length)).toBe(files.statePath.slice(0, -".json".length));
    });

    test("only one claim of a project's state succeeds, and it leaves no temporary file behind", () => {
        expect(claimLiveWorldRecord(statePath(), starting("first"))).toBe(true);
        expect(claimLiveWorldRecord(statePath(), starting("second"))).toBe(false);
        expect(readLiveWorldRecord(statePath())).toEqual(starting("first"));
        expect(readdirSync(stateFolder)).toEqual([basename(statePath())]);
    });

    test("a running record replaces the starting one, and removal needs the record's own start id", async () => {
        claimLiveWorldRecord(statePath(), starting("first"));
        await replaceLiveWorldRecord(statePath(), running("first"));
        expect(readLiveWorldRecord(statePath())).toEqual(running("first"));
        removeLiveWorldRecord(statePath(), "someone else");
        expect(existsSync(statePath())).toBe(true);
        removeLiveWorldRecord(statePath(), "first");
        expect(existsSync(statePath())).toBe(false);
        expect(readdirSync(stateFolder)).toEqual([]);
    });

    test("records parse only when every field has its type", () => {
        expect(liveWorldRecordOf(JSON.stringify(running("first")))).toEqual(running("first"));
        expect(liveWorldRecordOf("not json")).toBeUndefined();
        expect(liveWorldRecordOf(JSON.stringify({...running("first"), port: "80"}))).toBeUndefined();
        expect(liveWorldRecordOf(JSON.stringify({...starting("first"), backend: "gpu"}))).toBeUndefined();
        expect(liveWorldRecordOf(JSON.stringify({...starting("first"), status: "stopped"}))).toBeUndefined();
    });

    test("looking up finds nothing, a live record, or a stale one whose process ended, which it removes", () => {
        expect(lookUpLiveWorld(statePath(), ALIVE)).toEqual({kind: "none"});
        claimLiveWorldRecord(statePath(), starting("first"));
        expect(lookUpLiveWorld(statePath(), ALIVE)).toEqual({kind: "live", record: starting("first")});
        rmSync(statePath());
        claimLiveWorldRecord(statePath(), starting("first", ENDED_PID));
        expect(lookUpLiveWorld(statePath(), ALIVE)).toEqual({kind: "stale", record: starting("first", ENDED_PID)});
        expect(existsSync(statePath())).toBe(false);
    });

    test("an unreadable state file counts as no world and is removed, so the next start can claim the project", () => {
        claimLiveWorldRecord(statePath(), starting("first"));
        writeFileSync(statePath(), "{");
        expect(lookUpLiveWorld(statePath(), ALIVE)).toEqual({kind: "none"});
        expect(claimLiveWorldRecord(statePath(), starting("second"))).toBe(true);
    });

    test("this process is alive", () => {
        expect(isProcessAlive(process.pid)).toBe(true);
    });
});
