import * as fs from "fs";
import {tmpdir} from "os";
import {join} from "path";
import {afterEach, beforeEach, describe, expect, test} from "../../engine/testing/harness";
import type {WatchDepth} from "./folderContents";
import {FolderWatching} from "./folderWatching";
import type {FolderWatcher, FolderWatchOptions} from "./folderWatching";

const TEMP_PREFIX = "jsengine-folder-watching-";
const REMOVE_TREE = {recursive: true, force: true} as const;
const MAKE_PARENTS = {recursive: true} as const;
const SCENE = "scenes/main.scene.json";
const OLD_TEXT = "{}";
const NEW_TEXT = "{\"entities\": []}";

interface SystemWatcher {
    readonly folder: string;
    readonly options: FolderWatchOptions;
}

let folder: string;
let systemWatchers: SystemWatcher[];
let watching: FolderWatching;
let opened: FolderWatcher[];

function openSystemWatcher(watchedFolder: string, options: FolderWatchOptions): FolderWatcher {
    const watcher: SystemWatcher = {folder: watchedFolder, options};
    systemWatchers.push(watcher);
    return {
        close: () => {
            systemWatchers = systemWatchers.filter(each => each !== watcher);
        },
    };
}

function watchingWhere(restartsLoseChanges: boolean): FolderWatching {
    return new FolderWatching({systemWatch: openSystemWatcher, restartsLoseChanges});
}

function write(path: string, text: string): void {
    fs.mkdirSync(join(folder, path, ".."), MAKE_PARENTS);
    fs.writeFileSync(join(folder, path), text);
}

function follow(depth: WatchDepth, skipped: readonly string[] = []): (string | undefined)[] {
    const changes: (string | undefined)[] = [];
    opened.push(watching.watch(folder, {depth, skipsFolder: path => skipped.includes(path), changed: path => changes.push(path), failed: () => undefined}));
    return changes;
}

function systemReports(path: string | undefined): void {
    for (const watcher of systemWatchers.filter(each => each.folder === folder)) watcher.options.changed(path);
}

async function streamDelivers(): Promise<void> {
    await new Promise(resolveTurn => setImmediate(resolveTurn));
    const probes = systemWatchers.filter(each => each.folder !== folder && each.options.depth === "folder-only");
    expect(probes.length).toBe(1);
    probes[0].options.changed("pulse");
}

beforeEach(() => {
    folder = fs.mkdtempSync(join(tmpdir(), TEMP_PREFIX));
    systemWatchers = [];
    opened = [];
    watching = watchingWhere(true);
    write(SCENE, OLD_TEXT);
});

afterEach(() => {
    for (const watcher of opened) watcher.close();
    fs.rmSync(folder, REMOVE_TREE);
});

describe("watching folders where a new watcher restarts the event stream of all", () => {
    test("reports a save the system missed while the stream started", async () => {
        const changes = follow("tree");
        write(SCENE, NEW_TEXT);
        await streamDelivers();
        expect(changes).toEqual([SCENE]);
    });

    test("reports saves, new files and removed files missed while another watcher opened or closed", async () => {
        const changes = follow("tree");
        await streamDelivers();
        const otherFolder = fs.mkdtempSync(join(tmpdir(), TEMP_PREFIX));
        const other = watching.watch(otherFolder, {depth: "tree", changed: () => undefined, failed: () => undefined});
        write(SCENE, NEW_TEXT);
        await streamDelivers();
        expect(changes.splice(0)).toEqual([SCENE]);

        other.close();
        fs.rmSync(otherFolder, REMOVE_TREE);
        write("code/new.ts", NEW_TEXT);
        fs.rmSync(join(folder, SCENE));
        await streamDelivers();
        expect(changes.sort()).toEqual(["code", "code/new.ts", SCENE]);
    });

    test("reports a change once when the system reports it late, and the next change again", async () => {
        const changes = follow("tree");
        write(SCENE, NEW_TEXT);
        await streamDelivers();
        systemReports(SCENE);
        expect(changes).toEqual([SCENE]);
        write(SCENE, OLD_TEXT);
        systemReports(SCENE);
        expect(changes).toEqual([SCENE, SCENE]);
    });

    test("does not report again what the system reported", async () => {
        const changes = follow("tree");
        write(SCENE, NEW_TEXT);
        systemReports(SCENE);
        await streamDelivers();
        expect(changes).toEqual([SCENE]);
    });

    test("looks for changes when the system names no file", async () => {
        const changes = follow("tree");
        await streamDelivers();
        write(SCENE, NEW_TEXT);
        systemReports(undefined);
        expect(changes).toEqual([undefined, SCENE]);
    });

    test("looks neither into skipped folders nor below a folder watched alone", async () => {
        const wholeTree = follow("tree", ["dist"]), folderAlone = follow("folder-only");
        write("dist/game.js", NEW_TEXT);
        write(SCENE, NEW_TEXT);
        write("top.ts", NEW_TEXT);
        await streamDelivers();
        expect(wholeTree.sort()).toEqual([SCENE, "top.ts"]);
        expect(folderAlone.sort()).toEqual(["dist", "top.ts"]);
    });

    test("leaves no system watcher open after the last is closed", async () => {
        follow("tree");
        await streamDelivers();
        for (const watcher of opened.splice(0)) watcher.close();
        expect(systemWatchers).toEqual([]);
    });
});

test("where watchers do not disturb each other, changes come from the system alone", async () => {
    watching = watchingWhere(false);
    const changes = follow("tree");
    await new Promise(resolveTurn => setImmediate(resolveTurn));
    expect(systemWatchers.length).toBe(1);
    systemReports(SCENE);
    expect(changes).toEqual([SCENE]);
});
