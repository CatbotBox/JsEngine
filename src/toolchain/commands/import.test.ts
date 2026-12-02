import {existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from "fs";
import {tmpdir} from "os";
import {dirname, join} from "path";
import {afterEach, beforeEach, describe, expect, test} from "../../engine/testing/harness";
import {parseSpriteAnimationFile, SPRITE_ANIMATION_FILE_FORMAT, SPRITE_ANIMATION_FILE_VERSION} from "../../engine/animation";
import {consoleOverride} from "../../engine/debugging";
import {originalConsole} from "../../engine/debugging/originalConsole";
import {PROJECT_MANIFEST_FILE} from "../../engine/project/projectManifest";
import {CliError, EXIT_FAILURE, EXIT_SUCCESS, EXIT_USAGE} from "../cliArguments";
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
let printed: string[] = [];
let warned: string[] = [];
let recorder = originalConsole;

function ignore(): void {
}

function consoleRecorder(): Console {
    const methods: Record<string, (...args: unknown[]) => void> = {};
    for (const key in originalConsole) methods[key] = ignore;
    methods.log = (...args: unknown[]) => printed.push(args.map(String).join(" "));
    methods.warn = (...args: unknown[]) => warned.push(args.map(String).join(" "));
    return methods as unknown as Console;
}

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
    const target = join(root, path);
    mkdirSync(dirname(target), {recursive: true});
    writeFileSync(target, text);
}

function readProjectFile(path: string): string {
    return readFileSync(join(root, path), "utf8");
}

function importArgs(...options: readonly string[]): string[] {
    return ["aseprite", join(root, JSON_PATH), "--project", root, ...options];
}

async function failureOf(args: readonly string[]): Promise<CliError> {
    try {
        await importCommand(args);
    } catch (error) {
        if (error instanceof CliError) return error;
        throw error;
    }
    throw new Error("expected jsengine import to fail");
}

describe("jsengine import aseprite", () => {
    beforeEach(() => {
        root = mkdtempSync(join(tmpdir(), "jsengine-import-"));
        writeProjectFile(PROJECT_MANIFEST_FILE, "{}");
        writeProjectFile(JSON_PATH, ASEPRITE_TEXT);
        writeProjectFile(SHEET_PATH, "");
        printed = [];
        warned = [];
        recorder = consoleRecorder();
        consoleOverride.removeConsoleEventListener(originalConsole);
        consoleOverride.addConsoleEventListener(recorder);
    });

    afterEach(() => {
        consoleOverride.removeConsoleEventListener(recorder);
        consoleOverride.addConsoleEventListener(originalConsole);
        rmSync(root, {recursive: true, force: true});
    });

    test("writes the sheet's tags as clips next to the JSON and prints the path and each warning", async () => {
        expect(await importCommand(importArgs())).toBe(EXIT_SUCCESS);
        const written = JSON.parse(readProjectFile(ANIMATION_PATH));
        expect(written.format).toBe(SPRITE_ANIMATION_FILE_FORMAT);
        expect(written.version).toBe(SPRITE_ANIMATION_FILE_VERSION);
        expect(written.source).toEqual({
            sheet: SHEET_PATH,
            regions: FRAME_INDICES.map(index => ({x: index * FRAME_SIZE, y: 0, width: FRAME_SIZE, height: FRAME_SIZE})),
        });
        expect(written.clips).toEqual([
            {name: "walk", frames: [0, 1], frameMs: WALK_FRAME_MS, loop: "Loop"},
            {name: "hit", frames: [2], frameMs: HIT_FRAME_MS, loop: "Once"},
        ]);
        expect(parseSpriteAnimationFile(readProjectFile(ANIMATION_PATH), ANIMATION_PATH).clips.map(clip => clip.name)).toEqual(["walk", "hit"]);
        expect(printed.length).toBe(1);
        expect(printed[0].startsWith("wrote ")).toBe(true);
        expect(printed[0].endsWith(ANIMATION_PATH)).toBe(true);
        expect(warned.length).toBe(1);
        expect(warned[0].startsWith("warning: ")).toBe(true);
        expect(warned[0].includes(`repeats ${REPEATED_TIMES} times`)).toBe(true);
    });

    test("--out names another file in the project", async () => {
        expect(await importCommand(importArgs("--out", join(root, OUT_PATH)))).toBe(EXIT_SUCCESS);
        expect(existsSync(join(root, OUT_PATH))).toBe(true);
        expect(existsSync(join(root, ANIMATION_PATH))).toBe(false);
    });

    test("--out must be a .spriteanim.json inside the project", async () => {
        expect((await failureOf(importArgs("--out", join(root, "anim/walker.json")))).exitCode).toBe(EXIT_USAGE);
        expect((await failureOf(importArgs("--out", join(root, "..", "walker.spriteanim.json")))).exitCode).toBe(EXIT_FAILURE);
    });

    test("an existing file is overwritten only with --force", async () => {
        writeProjectFile(ANIMATION_PATH, OLD_TEXT);
        const failure = await failureOf(importArgs());
        expect(failure.exitCode).toBe(EXIT_FAILURE);
        expect(failure.message.includes("--force")).toBe(true);
        expect(readProjectFile(ANIMATION_PATH)).toBe(OLD_TEXT);
        expect(await importCommand(importArgs("--force"))).toBe(EXIT_SUCCESS);
        expect(JSON.parse(readProjectFile(ANIMATION_PATH)).format).toBe(SPRITE_ANIMATION_FILE_FORMAT);
    });

    test("a JSON outside the project is refused", async () => {
        const outside = mkdtempSync(join(tmpdir(), "jsengine-import-outside-"));
        try {
            writeFileSync(join(outside, "hero.json"), ASEPRITE_TEXT);
            const failure = await failureOf(["aseprite", join(outside, "hero.json"), "--project", root]);
            expect(failure.exitCode).toBe(EXIT_FAILURE);
            expect(failure.message.includes("outside the project")).toBe(true);
        } finally {
            rmSync(outside, {recursive: true, force: true});
        }
    });

    test("a sheet image missing from the project fails naming it, and nothing is written", async () => {
        rmSync(join(root, SHEET_PATH));
        const failure = await failureOf(importArgs());
        expect(failure.exitCode).toBe(EXIT_FAILURE);
        expect(failure.message.includes(SHEET_PATH)).toBe(true);
        expect(existsSync(join(root, ANIMATION_PATH))).toBe(false);
    });

    test("an unknown kind is a usage error listing the supported kinds", async () => {
        const failure = await failureOf(["tiled", join(root, JSON_PATH), "--project", root]);
        expect(failure.exitCode).toBe(EXIT_USAGE);
        expect(failure.message.includes("aseprite")).toBe(true);
        expect((await failureOf([])).exitCode).toBe(EXIT_USAGE);
        expect((await failureOf(["aseprite", "--project", root])).exitCode).toBe(EXIT_USAGE);
    });

    test("invalid JSON fails naming the file", async () => {
        writeProjectFile(JSON_PATH, "{\"frames\": [");
        const failure = await failureOf(importArgs());
        expect(failure.exitCode).toBe(EXIT_FAILURE);
        expect(failure.message.includes("not valid JSON")).toBe(true);
        expect(existsSync(join(root, ANIMATION_PATH))).toBe(false);
    });
});
