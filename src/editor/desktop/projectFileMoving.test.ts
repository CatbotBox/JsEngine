import {afterEach, beforeEach, describe, expect, test} from "../../engine/testing/harness";
import type * as Fs from "fs";
import type * as Os from "os";
import type * as Path from "path";
import type {PlannedUpdate} from "../project/projectFileMoves";
import {moveFiles} from "./projectFileMoving";
import type {AbsoluteMove} from "./projectFileMoving";

const fs = require("fs") as typeof Fs;
const os = require("os") as typeof Os;
const path = require("path") as typeof Path;

const SCENE = "a.scene.json";
const OTHER = "b.scene.json";
const NAMED_BEFORE = "\"cube.obj\"";
const NAMED_AFTER = "\"box.obj\"";

let folder = "";

function text(name: string): string | undefined {
    const absolute = path.join(folder, name);
    return fs.existsSync(absolute) ? fs.readFileSync(absolute, "utf8") : undefined;
}

function put(name: string, contents: string): void {
    fs.writeFileSync(path.join(folder, name), contents);
}

function moveOf(from: string, to: string): AbsoluteMove {
    return {from, to, absoluteFrom: path.join(folder, from), absoluteTo: path.join(folder, to)};
}

function updateOf(name: string): PlannedUpdate {
    const encoder = new TextEncoder();
    return {path: name, before: encoder.encode(NAMED_BEFORE), after: encoder.encode(NAMED_AFTER), updated: {path: name, version: "", alreadyNamed: []}};
}

async function problemOf(moves: readonly AbsoluteMove[], updates: readonly PlannedUpdate[]): Promise<string | undefined> {
    return await moveFiles(folder, moves, updates).then(() => undefined, (error: Error) => error.message);
}

beforeEach(() => {
    folder = fs.mkdtempSync(path.join(os.tmpdir(), "jsengine-moving-"));
    put("cube.obj", "cube");
    put(SCENE, NAMED_BEFORE);
    put(OTHER, NAMED_BEFORE);
});

afterEach(() => fs.rmSync(folder, {recursive: true, force: true}));

describe("moving files on the disk", () => {
    test("the files that use them are written and then everything is moved, into new folders too", async () => {
        expect(await problemOf([moveOf("cube.obj", "models/box.obj"), moveOf(OTHER, "scenes/b.scene.json")], [updateOf(SCENE), updateOf(OTHER)])).toBeUndefined();
        expect([text("models/box.obj"), text("cube.obj"), text(SCENE), text("scenes/b.scene.json"), text(OTHER)]).toEqual(["cube", undefined, NAMED_AFTER, NAMED_AFTER, undefined]);
    });

    test("a file that changed since it was read stops it, and those written before get their old contents back", async () => {
        put(OTHER, "changed");
        expect(await problemOf([moveOf("cube.obj", "box.obj")], [updateOf(SCENE), updateOf(OTHER)])).toBe(`${OTHER} changed in the meantime; nothing was renamed or moved`);
        expect([text(SCENE), text(OTHER), text("cube.obj"), text("box.obj")]).toEqual([NAMED_BEFORE, "changed", "cube", undefined]);
    });

    test("a move that fails is named, and the moves and files before it are put back", async () => {
        const problem = await problemOf([moveOf("cube.obj", "box.obj"), moveOf("gone.obj", "here.obj")], [updateOf(SCENE), updateOf(OTHER)]);
        expect(problem?.startsWith("gone.obj could not be written, so nothing was renamed or moved: ")).toBe(true);
        expect([text(SCENE), text(OTHER), text("cube.obj"), text("box.obj")]).toEqual([NAMED_BEFORE, NAMED_BEFORE, "cube", undefined]);
    });
});
