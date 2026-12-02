import type * as Fs from "fs";
import type * as Path from "path";
import {describe, expect, test} from "../testing/harness";
import {MemoryFileSource, MemoryPlatform} from "../testing/memoryPlatform";
import {registerBuiltinImageDecoders} from "../assets/image/builtinDecoders";
import {deflateStored} from "../assets/image/deflate";
import {inflate} from "../assets/image/inflate";
import {encodePng} from "../assets/image/png";
import {platformSceneAssetLoader} from "../scene/sceneAssets";
import {importAsepriteSpriteAnimation, isAsepriteSheetJson} from "./asepriteSpriteAnimation";
import type {AsepriteSpriteAnimationImport} from "./asepriteSpriteAnimation";
import {LoopMode} from "./loopMode";
import {SPRITE_ANIMATION_ASSET_TYPE} from "./spriteAnimationAssetType";
import {SPRITE_ANIMATION_FILE_FORMAT, SPRITE_ANIMATION_FILE_VERSION, spriteAnimationFileText} from "./spriteAnimationFile";

const fs = require("fs") as typeof Fs;
const path = require("path") as typeof Path;

registerBuiltinImageDecoders();

const FIXTURES_FOLDER = path.join(__dirname, "fixtures");
const ARRAY_FIXTURE = "hero.aseprite-array.json";
const HASH_FIXTURE = "hero.aseprite-hash.json";
const JSON_PATH = "art/hero.json";
const SHEET_PATH = "art/hero.png";
const ANIMATION_PATH = "art/hero.spriteanim.json";
const LABEL = `Aseprite sheet "${JSON_PATH}"`;
const SHEET_WIDTH = 16;
const SHEET_HEIGHT = 12;
const RGBA_BYTES = 4;
const RED_PER_COLUMN = 16;
const GREEN_PER_ROW = 20;
const BLUE = 128;
const OPAQUE = 255;
const ASEPRITE_APP = "https://www.aseprite.org/";

interface Rectangle {
    readonly x: number;
    readonly y: number;
    readonly w: number;
    readonly h: number;
}

interface ExpectedClip {
    readonly name: string;
    readonly frames: readonly number[];
    readonly durationsMs: readonly number[];
    readonly loop: LoopMode;
}

const RECTANGLES: readonly Rectangle[] = [
    {x: 0, y: 0, w: 4, h: 3},
    {x: 5, y: 0, w: 3, h: 5},
    {x: 9, y: 1, w: 6, h: 2},
    {x: 0, y: 4, w: 2, h: 2},
    {x: 3, y: 6, w: 5, h: 4},
    {x: 10, y: 5, w: 4, h: 6},
];

const EXPECTED_CLIPS: readonly ExpectedClip[] = [
    {name: "idle", frames: [0, 1, 2], durationsMs: [100, 100, 100], loop: LoopMode.Loop},
    {name: "back", frames: [3, 2, 1], durationsMs: [80, 100, 100], loop: LoopMode.Loop},
    {name: "bounce", frames: [2, 3, 4], durationsMs: [100, 80, 120], loop: LoopMode.PingPong},
    {name: "bounceBack", frames: [5, 4, 3], durationsMs: [120, 120, 80], loop: LoopMode.PingPong},
    {name: "hit", frames: [4, 5], durationsMs: [120, 120], loop: LoopMode.Once},
    {name: "spin", frames: [0, 1], durationsMs: [100, 100], loop: LoopMode.Loop},
];

const SPIN_WARNING = `tag "spin" repeats 3 times in Aseprite; imported as Loop`;

function fixtureText(name: string): string {
    return fs.readFileSync(path.join(FIXTURES_FOLDER, name), "utf8");
}

function sheetPixel(x: number, y: number): number[] {
    return [x * RED_PER_COLUMN, y * GREEN_PER_ROW, BLUE, OPAQUE];
}

function sheetPng(): Uint8Array {
    const rgba = new Uint8Array(SHEET_WIDTH * SHEET_HEIGHT * RGBA_BYTES);
    for (let y = 0; y < SHEET_HEIGHT; y++) {
        for (let x = 0; x < SHEET_WIDTH; x++) rgba.set(sheetPixel(x, y), (y * SHEET_WIDTH + x) * RGBA_BYTES);
    }
    return encodePng(SHEET_WIDTH, SHEET_HEIGHT, rgba, deflateStored);
}

function rectanglePixels({x, y, w, h}: Rectangle): number[] {
    const pixels: number[] = [];
    for (let row = y; row < y + h; row++) {
        for (let column = x; column < x + w; column++) pixels.push(...sheetPixel(column, row));
    }
    return pixels;
}

function frame(rectangle: Rectangle, duration: number): object {
    const {w, h} = rectangle;
    return {frame: rectangle, rotated: false, trimmed: false, spriteSourceSize: {x: 0, y: 0, w, h}, sourceSize: {w, h}, duration};
}

function asepriteJson(fields: {frames?: unknown, meta?: object} = {}): object {
    return {
        frames: fields.frames ?? [frame(RECTANGLES[0], 100), frame(RECTANGLES[1], 100), frame(RECTANGLES[2], 150)],
        meta: {app: ASEPRITE_APP, version: "1.3.7", image: "hero.png", format: "RGBA8888", size: {w: SHEET_WIDTH, h: SHEET_HEIGHT}, scale: "1", ...fields.meta},
    };
}

function imported(fields: {frames?: unknown, meta?: object} = {}, jsonPath: string = JSON_PATH): AsepriteSpriteAnimationImport {
    return importAsepriteSpriteAnimation(JSON.stringify(asepriteJson(fields)), jsonPath);
}

function withTags(...frameTags: object[]): AsepriteSpriteAnimationImport {
    return imported({meta: {frameTags}});
}

function failure(fields: {frames?: unknown, meta?: object}): () => unknown {
    return () => imported(fields);
}

function tagFailure(...frameTags: object[]): () => unknown {
    return () => withTags(...frameTags);
}

describe("Aseprite sprite sheet import", () => {
    test("isAsepriteSheetJson needs frames, meta.image and an Aseprite meta.app", () => {
        expect(isAsepriteSheetJson(JSON.parse(fixtureText(ARRAY_FIXTURE)))).toBe(true);
        expect(isAsepriteSheetJson(JSON.parse(fixtureText(HASH_FIXTURE)))).toBe(true);
        expect(isAsepriteSheetJson(asepriteJson({meta: {app: "Aseprite 1.2"}}))).toBe(true);
        expect(isAsepriteSheetJson(asepriteJson({meta: {app: "TexturePacker"}}))).toBe(false);
        expect(isAsepriteSheetJson(asepriteJson({meta: {app: undefined}}))).toBe(false);
        expect(isAsepriteSheetJson(asepriteJson({meta: {image: 3}}))).toBe(false);
        expect(isAsepriteSheetJson(asepriteJson({frames: "hero"}))).toBe(false);
        expect(isAsepriteSheetJson({meta: {app: ASEPRITE_APP, image: "hero.png"}})).toBe(false);
        expect(isAsepriteSheetJson({frames: []})).toBe(false);
        expect(isAsepriteSheetJson([])).toBe(false);
        expect(isAsepriteSheetJson(null)).toBe(false);
    });

    test("the array and hash fixtures import to the same document with regions, tag clips, paths and the repeat warning", () => {
        const fromArray = importAsepriteSpriteAnimation(fixtureText(ARRAY_FIXTURE), JSON_PATH);
        const fromHash = importAsepriteSpriteAnimation(fixtureText(HASH_FIXTURE), JSON_PATH);
        expect(fromHash).toEqual(fromArray);
        expect([fromArray.animationPath, fromArray.sheetPath, fromArray.warnings]).toEqual([ANIMATION_PATH, SHEET_PATH, [SPIN_WARNING]]);
        expect(fromArray.document).toEqual({
            format: SPRITE_ANIMATION_FILE_FORMAT,
            version: SPRITE_ANIMATION_FILE_VERSION,
            source: {sheet: SHEET_PATH, regions: RECTANGLES.map(({x, y, w, h}) => ({x, y, width: w, height: h}))},
            clips: [
                {name: "idle", frames: [0, 1, 2], frameMs: 100, loop: "Loop"},
                {name: "back", frames: [3, 2, 1], frameDurationsMs: [80, 100, 100], loop: "Loop"},
                {name: "bounce", frames: [2, 3, 4], frameDurationsMs: [100, 80, 120], loop: "PingPong"},
                {name: "bounceBack", frames: [5, 4, 3], frameDurationsMs: [120, 120, 80], loop: "PingPong"},
                {name: "hit", frames: [4, 5], frameMs: 120, loop: "Once"},
                {name: "spin", frames: [0, 1], frameMs: 100, loop: "Loop"},
            ],
        });
    });

    test("a fixture round trip: the written file loads frames equal to the PNG at the Aseprite rectangles", () => {
        for (const fixture of [ARRAY_FIXTURE, HASH_FIXTURE]) {
            const result = importAsepriteSpriteAnimation(fixtureText(fixture), JSON_PATH);
            const files = new MemoryFileSource({[result.sheetPath]: sheetPng()});
            files.write(result.animationPath, new TextEncoder().encode(spriteAnimationFileText(result.document)));
            const platform = new MemoryPlatform({fileSource: files, inflate});
            const animation = SPRITE_ANIMATION_ASSET_TYPE.load(result.animationPath, platformSceneAssetLoader({files: platform.files, inflate: platform.inflate}));
            expect(animation.clipNames).toEqual(EXPECTED_CLIPS.map(clip => clip.name));
            for (const expected of EXPECTED_CLIPS) {
                const clip = animation.clipNamed(expected.name)!;
                const rectangles = expected.frames.map(index => RECTANGLES[index]);
                expect(clip.frames.map(image => [image.sizeX, image.sizeY])).toEqual(rectangles.map(({w, h}) => [w, h]));
                expect(clip.frames.map(image => [...image.rgba])).toEqual(rectangles.map(rectanglePixels));
                expect([clip.frameDurationsMs, clip.loop]).toEqual([expected.durationsMs, expected.loop]);
            }
        }
    });

    test("without tags one Loop clip named after the json holds every frame", () => {
        const result = imported({}, "hero.json");
        expect([result.animationPath, result.sheetPath, result.warnings]).toEqual(["hero.spriteanim.json", "hero.png", []]);
        expect(result.document.clips).toEqual([{name: "hero", frames: [0, 1, 2], frameDurationsMs: [100, 100, 150], loop: "Loop"}]);
        expect(imported({meta: {frameTags: []}}).document.clips).toEqual([{name: "hero", frames: [0, 1, 2], frameDurationsMs: [100, 100, 150], loop: "Loop"}]);
    });

    test("equal durations write frameMs, different ones frameDurationsMs, and numeric repeats map like strings", () => {
        const result = withTags(
            {name: "same", from: 0, to: 1, direction: "forward", repeat: 1},
            {name: "mixed", from: 1, to: 2, direction: "forward", repeat: 0},
            {name: "twice", from: 2, to: 2, direction: "reverse", repeat: 2},
        );
        expect(result.document.clips).toEqual([
            {name: "same", frames: [0, 1], frameMs: 100, loop: "Once"},
            {name: "mixed", frames: [1, 2], frameDurationsMs: [100, 150], loop: "Loop"},
            {name: "twice", frames: [2], frameMs: 150, loop: "Loop"},
        ]);
        expect(result.warnings).toEqual([`tag "twice" repeats 2 times in Aseprite; imported as Loop`]);
    });

    test("a ping-pong tag stays PingPong at any repeat count and warns when the count is not endless", () => {
        const result = withTags(
            {name: "bounce", from: 0, to: 2, direction: "pingpong", repeat: "1"},
            {name: "sway", from: 0, to: 1, direction: "pingpong_reverse", repeat: "0"},
        );
        expect(result.document.clips).toEqual([
            {name: "bounce", frames: [0, 1, 2], frameDurationsMs: [100, 100, 150], loop: "PingPong"},
            {name: "sway", frames: [1, 0], frameMs: 100, loop: "PingPong"},
        ]);
        expect(result.warnings).toEqual([`tag "bounce" plays once in Aseprite; imported as PingPong`]);
    });

    test("meta.image resolves against the json's folder and may not leave the project", () => {
        expect(imported({meta: {image: "../sheets/./hero.png"}}).sheetPath).toBe("sheets/hero.png");
        expect(imported({meta: {image: "sheets\\hero.png"}}).sheetPath).toBe("art/sheets/hero.png");
        expect(failure({meta: {image: "../../hero.png"}})).toThrow(`${LABEL}: meta.image must be a path inside the project, got "../../hero.png"`);
        expect(() => imported({meta: {image: "../hero.png"}}, "hero.json")).toThrow(`Aseprite sheet "hero.json": meta.image must be a path inside the project, got "../hero.png"`);
        expect(failure({meta: {image: "/abs/hero.png"}})).toThrow(`${LABEL}: meta.image must be a non-empty path relative to the json's folder, got "/abs/hero.png"`);
        expect(failure({meta: {image: ""}})).toThrow(`${LABEL}: meta.image must be a non-empty path relative to the json's folder, got ""`);
    });

    test("rotated and trimmed frames are rejected naming the export setting", () => {
        const rotated = {...frame(RECTANGLES[1], 100), rotated: true};
        expect(failure({frames: [frame(RECTANGLES[0], 100), rotated]})).toThrow(`${LABEL}: frames[1].rotated is true; export without Rotate`);
        const trimmed = {...frame(RECTANGLES[0], 100), trimmed: true};
        expect(failure({frames: {"hero 0.aseprite": trimmed}})).toThrow(`${LABEL}: frames["hero 0.aseprite"].trimmed is true; export without Trim`);
        const offset = {...frame(RECTANGLES[0], 100), spriteSourceSize: {x: 1, y: 0, w: 4, h: 3}, sourceSize: {w: 5, h: 3}};
        expect(failure({frames: [offset]})).toThrow(`${LABEL}: frames[0].spriteSourceSize {"x":1,"y":0,"w":4,"h":3} is not the full sourceSize at 0,0; export without Trim`);
        const cropped = {...frame(RECTANGLES[0], 100), sourceSize: {w: 8, h: 3}};
        expect(failure({frames: [cropped]})).toThrow(`${LABEL}: frames[0].spriteSourceSize {"x":0,"y":0,"w":4,"h":3} is not the full sourceSize at 0,0; export without Trim`);
    });

    test("bad durations and frame rectangles name the frame key", () => {
        expect(failure({frames: [frame(RECTANGLES[0], 0)]})).toThrow(`${LABEL}: frames[0].duration must be a finite number > 0, got 0`);
        expect(failure({frames: [frame(RECTANGLES[0], 100), {...frame(RECTANGLES[1], 100), duration: "fast"}]})).toThrow(`${LABEL}: frames[1].duration must be a finite number > 0, got "fast"`);
        expect(failure({frames: [{...frame(RECTANGLES[0], 100), duration: undefined}]})).toThrow(`${LABEL}: frames[0].duration must be a finite number > 0, got nothing`);
        expect(failure({frames: [{...frame(RECTANGLES[0], 100), frame: {x: 0, y: 0, w: 0, h: 3}, spriteSourceSize: undefined}]}))
            .toThrow(`${LABEL}: frames[0].frame.w must be a whole number >= 1, got 0`);
        expect(failure({frames: []})).toThrow(`${LABEL}: frames must be a non-empty array or object of frames, got []`);
        expect(failure({frames: ["hero"]})).toThrow(`${LABEL}: frames[0] must be an object, got "hero"`);
    });

    test("tag errors name the tag and key", () => {
        expect(tagFailure({name: "walk", from: 1, to: 3, direction: "forward"})).toThrow(`${LABEL}: meta.frameTags[0].to must be a frame index from 1 to 2, got 3`);
        expect(tagFailure({name: "walk", from: 2, to: 1, direction: "forward"})).toThrow(`${LABEL}: meta.frameTags[0].to must be a frame index from 2 to 2, got 1`);
        expect(tagFailure({name: "walk", from: -1, to: 1, direction: "forward"})).toThrow(`${LABEL}: meta.frameTags[0].from must be a frame index from 0 to 2, got -1`);
        expect(tagFailure({name: "walk", from: 0, to: 1, direction: "forward"}, {name: "walk", from: 1, to: 2, direction: "reverse"}))
            .toThrow(`${LABEL}: meta.frameTags[1].name must be a name no earlier tag uses, got "walk"`);
        expect(tagFailure({name: "walk", from: 0, to: 1, direction: "sideways"}))
            .toThrow(`${LABEL}: meta.frameTags[0].direction must be one of "forward", "reverse", "pingpong", "pingpong_reverse", got "sideways"`);
        expect(tagFailure({name: "walk", from: 0, to: 1})).toThrow(`${LABEL}: meta.frameTags[0].direction must be one of`);
        expect(tagFailure({name: "", from: 0, to: 1, direction: "forward"})).toThrow(`${LABEL}: meta.frameTags[0].name must be a non-empty string, got ""`);
        expect(tagFailure({name: "walk", from: 0, to: 1, direction: "forward", repeat: "often"}))
            .toThrow(`${LABEL}: meta.frameTags[0].repeat must be a whole number >= 0, as a number or a string, got "often"`);
        expect(failure({meta: {frameTags: "walk"}})).toThrow(`${LABEL}: meta.frameTags must be an array of tags, got "walk"`);
    });

    test("documents that are not Aseprite sheets are rejected naming the key", () => {
        expect(() => importAsepriteSpriteAnimation("{", JSON_PATH)).toThrow(`${LABEL} is not valid JSON`);
        expect(() => importAsepriteSpriteAnimation("[]", JSON_PATH)).toThrow(`${LABEL}: the document must be an object, got []`);
        expect(() => importAsepriteSpriteAnimation(JSON.stringify({frames: []}), JSON_PATH)).toThrow(`${LABEL}: meta must be an object, got nothing`);
        expect(failure({meta: {app: "TexturePacker"}})).toThrow(`${LABEL}: meta.app must be a string mentioning "aseprite", got "TexturePacker"`);
    });
});
