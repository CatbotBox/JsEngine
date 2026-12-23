import {existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from "fs";
import {tmpdir} from "os";
import {basename, join} from "path";
import {afterEach, beforeEach, describe, expect, test} from "../../engine/testing/harness";
import {parseSpriteAnimationFile, SPRITE_ANIMATION_FILE_FORMAT} from "../../engine/animation";
import {PROJECT_MANIFEST_FILE} from "../../engine/project/projectManifest";
import {capturedConsole} from "../../engine/testing/consoleCapture";
import {EXIT_FAILURE, EXIT_SUCCESS, EXIT_USAGE} from "../cliArguments";
import {cliFailureOf, usageErrorOf} from "../testing/cliFailures";
import {writeFileUnder} from "../testing/projectFixture";
import {importCommand} from "./import";

const JSON_PATH = "sprites/hero.json";
const SHEET_PATH = "sprites/hero.png";
const ANIMATION_PATH = "sprites/hero.spriteanim.json";
const OUT_PATH = "anim/walker.spriteanim.json";
const OLD_TEXT = "{}";
const FRAME_SIZE = 16;
const WALK_FRAME_MS = 100;
const HIT_FRAME_MS = 200;
const REPEATED_TIMES = 3;
const FRAME_INDICES: readonly number[] = [0, 1, 2];
const ASEPRITE_APP = "https://www.aseprite.org/";

let root = "";
function frame(index: number, durationMs: number): object {
    return {
        frame: {x: index * FRAME_SIZE, y: 0, w: FRAME_SIZE, h: FRAME_SIZE},
        rotated: false,
        trimmed: false,
        spriteSourceSize: {x: 0, y: 0, w: FRAME_SIZE, h: FRAME_SIZE},
        sourceSize: {w: FRAME_SIZE, h: FRAME_SIZE},
        duration: durationMs,
    };
}

const ASEPRITE_TEXT = JSON.stringify({
    frames: FRAME_INDICES.map(index => frame(index, index === FRAME_INDICES.length - 1 ? HIT_FRAME_MS : WALK_FRAME_MS)),
    meta: {
        app: ASEPRITE_APP,
        version: "1.3",
        image: "hero.png",
        format: "RGBA8888",
        size: {w: FRAME_SIZE * FRAME_INDICES.length, h: FRAME_SIZE},
        scale: "1",
        frameTags: [
            {name: "walk", from: 0, to: 1, direction: "forward", repeat: String(REPEATED_TIMES)},
            {name: "hit", from: 2, to: 2, direction: "forward", repeat: "1"},
        ],
    },
});

function writeProjectFile(path: string, text: string): void {
    writeFileUnder(root, path, text);
}

function readProjectFile(path: string): string {
    return readFileSync(join(root, path), "utf8");
}

function importArgs(...options: readonly string[]): string[] {
    return ["aseprite", join(root, JSON_PATH), "--project", root, ...options];
}

describe("jsengine import aseprite", () => {
    beforeEach(() => {
        root = mkdtempSync(join(tmpdir(), "jsengine-import-"));
        writeProjectFile(PROJECT_MANIFEST_FILE, "{}");
        writeProjectFile(JSON_PATH, ASEPRITE_TEXT);
        writeProjectFile(SHEET_PATH, "");
    });

    afterEach(() => {
        rmSync(root, {recursive: true, force: true});
    });

    test("writes the sheet's tags as clips next to the JSON and prints the path and each warning", async () => {
        const {logs, warnings} = await capturedConsole(async () => {
            expect(await importCommand(importArgs())).toBe(EXIT_SUCCESS);
        });
        const written = JSON.parse(readProjectFile(ANIMATION_PATH));
        expect(written.source).toEqual({
            sheet: SHEET_PATH,
            regions: FRAME_INDICES.map(index => ({x: index * FRAME_SIZE, y: 0, width: FRAME_SIZE, height: FRAME_SIZE})),
        });
        expect(written.clips).toEqual([
            {name: "walk", frames: [0, 1], frameMs: WALK_FRAME_MS, loop: "Loop"},
            {name: "hit", frames: [2], frameMs: HIT_FRAME_MS, loop: "Once"},
        ]);
        expect(parseSpriteAnimationFile(readProjectFile(ANIMATION_PATH), ANIMATION_PATH).clips.length).toBe(2);
        expect([logs.length, logs[0].startsWith("wrote "), logs[0].endsWith(ANIMATION_PATH)]).toEqual([1, true, true]);
        expect([warnings.length, warnings[0].startsWith("warning: "), warnings[0].includes(`repeats ${REPEATED_TIMES} times`)]).toEqual([1, true, true]);
    });

    test("--out names another .spriteanim.json file inside the project, and an existing one is overwritten only with --force", async () => {
        const toOut = (path: string, ...options: readonly string[]) => importCommand(importArgs("--out", join(root, path), ...options));
        expect((await cliFailureOf(toOut("anim/walker.json"))).exitCode).toBe(EXIT_USAGE);
        expect((await cliFailureOf(toOut("../walker.spriteanim.json"))).exitCode).toBe(EXIT_FAILURE);
        writeProjectFile(OUT_PATH, OLD_TEXT);
        const {exitCode, message} = await cliFailureOf(toOut(OUT_PATH));
        expect([exitCode, message.includes("--force"), readProjectFile(OUT_PATH)]).toEqual([EXIT_FAILURE, true, OLD_TEXT]);
        await capturedConsole(async () => {
            expect(await toOut(OUT_PATH, "--force")).toBe(EXIT_SUCCESS);
        });
        expect([JSON.parse(readProjectFile(OUT_PATH)).format, existsSync(join(root, ANIMATION_PATH))]).toEqual([SPRITE_ANIMATION_FILE_FORMAT, false]);
    });

    test("a JSON outside the project is refused", async () => {
        const outside = join(root, "..", `${basename(root)}-hero.json`);
        writeFileSync(outside, ASEPRITE_TEXT);
        try {
            const failure = await cliFailureOf(importCommand(["aseprite", outside, "--project", root]));
            expect([failure.exitCode, failure.message.includes("outside the project")]).toEqual([EXIT_FAILURE, true]);
        } finally {
            rmSync(outside);
        }
    });

    test("a missing sheet image or invalid JSON fails naming the fault, and nothing is written", async () => {
        rmSync(join(root, SHEET_PATH));
        const missingSheet = await cliFailureOf(importCommand(importArgs()));
        writeProjectFile(JSON_PATH, "{\"frames\": [");
        const invalid = await cliFailureOf(importCommand(importArgs()));
        expect([missingSheet, invalid].map(failure => failure.exitCode)).toEqual([EXIT_FAILURE, EXIT_FAILURE]);
        expect([missingSheet.message.includes(SHEET_PATH), invalid.message.includes("not valid JSON"), existsSync(join(root, ANIMATION_PATH))]).toEqual([true, true, false]);
    });

    test("an unknown kind is a usage error listing the supported kinds, and the kind and the file are needed", async () => {
        expect((await usageErrorOf(importCommand(["tiled", join(root, JSON_PATH), "--project", root]))).includes("aseprite")).toBe(true);
        await usageErrorOf(importCommand([]));
        await usageErrorOf(importCommand(["aseprite", "--project", root]));
    });
});
