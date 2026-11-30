import {describe, expect, test} from "../testing/harness";
import {LoopMode} from "./loopMode";
import {
    isSpriteAnimationFile,
    migrateSpriteAnimationJson,
    parseSpriteAnimationFile,
    SPRITE_ANIMATION_FILE_FORMAT,
    SPRITE_ANIMATION_FILE_VERSION,
    spriteAnimationFileText,
    spriteAnimationImagePaths,
} from "./spriteAnimationFile";

const ANIMATION_PATH = "sprites/coin.spriteanim.json";
const LABEL = `Sprite animation "${ANIMATION_PATH}"`;
const NEWER_VERSION = SPRITE_ANIMATION_FILE_VERSION + 1;
const SHEET = {sheet: "sprites/coin.png", frameWidth: 8, frameHeight: 8};
const REGIONS = {sheet: "sprites/coin.png", regions: [{x: 0, y: 0, width: 8, height: 6}, {x: 9, y: 2, width: 4, height: 12}]};
const SPIN = {name: "spin", frames: [0, 1, 2, 3], frameMs: 100, loop: "Loop"};
const SPIN_TIMED = {name: "spin", frames: [0, 1, 2, 3], frameDurationsMs: [100, 100, 100, 100], loop: "Loop"};

function animationFile(fields: object): string {
    return JSON.stringify({format: SPRITE_ANIMATION_FILE_FORMAT, version: SPRITE_ANIMATION_FILE_VERSION, ...fields});
}

function failure(fields: object): () => unknown {
    return () => parseSpriteAnimationFile(animationFile(fields), ANIMATION_PATH);
}

describe("sprite animation files", () => {
    test("a sheet source with clips parses, expanding frameMs and defaulting spacing, margin and flipX", () => {
        const parsed = parseSpriteAnimationFile(animationFile({
            source: SHEET,
            clips: [SPIN, {name: "walkLeft", frames: [4, 5], frameDurationsMs: [120, 80], loop: "PingPong", flipX: true}],
        }), ANIMATION_PATH);
        expect(parsed.source).toEqual({...SHEET, spacing: 0, margin: 0});
        expect(parsed.clips).toEqual([
            {name: "spin", frames: [0, 1, 2, 3], frameDurationsMs: [100, 100, 100, 100], loop: LoopMode.Loop, flipX: false},
            {name: "walkLeft", frames: [4, 5], frameDurationsMs: [120, 80], loop: LoopMode.PingPong, flipX: true},
        ]);
        expect(spriteAnimationImagePaths(parsed)).toEqual([SHEET.sheet]);
    });

    test("a sheet keeps its spacing and margin, and an image list gives its paths", () => {
        const sheet = parseSpriteAnimationFile(animationFile({source: {...SHEET, spacing: 2, margin: 1}, clips: [SPIN]}));
        expect(sheet.source).toEqual({...SHEET, spacing: 2, margin: 1});
        const images = ["sprites/a.png", "sprites/b.pattern.json"];
        const list = parseSpriteAnimationFile(animationFile({source: {images}, clips: [{name: "blink", frames: [0, 1, 0], frameMs: 50, loop: "Once"}]}));
        expect(list.source).toEqual({images});
        expect(list.clips[0].loop).toBe(LoopMode.Once);
        expect(spriteAnimationImagePaths(list)).toEqual(images);
    });

    test("a regions source keeps its regions in order and gives the sheet as its image", () => {
        const parsed = parseSpriteAnimationFile(animationFile({source: REGIONS, clips: [{name: "pop", frames: [1, 0], frameMs: 80, loop: "Once"}]}), ANIMATION_PATH);
        expect(parsed.source).toEqual(REGIONS);
        expect(spriteAnimationImagePaths(parsed)).toEqual([REGIONS.sheet]);
    });

    test("the file suffix is recognised case-insensitively", () => {
        expect(isSpriteAnimationFile(ANIMATION_PATH)).toBe(true);
        expect(isSpriteAnimationFile("SPRITES/COIN.SPRITEANIM.JSON")).toBe(true);
        expect(isSpriteAnimationFile("sprites/coin.json")).toBe(false);
    });

    test("file text is two-space JSON ending in a newline and parses back", () => {
        const document = migrateSpriteAnimationJson(animationFile({source: SHEET, clips: [SPIN]}));
        const text = spriteAnimationFileText(document);
        expect(text).toBe(JSON.stringify(document, null, 2) + "\n");
        expect(parseSpriteAnimationFile(text)).toEqual(parseSpriteAnimationFile(animationFile({source: SHEET, clips: [SPIN]})));
    });

    test("format and version errors name the file", () => {
        const parse = (source: unknown) => () => parseSpriteAnimationFile(source, ANIMATION_PATH);
        expect(parse("{")).toThrow(`${LABEL} is not valid JSON`);
        expect(parse("[]")).toThrow(`${LABEL}: the document must be an object, got []`);
        expect(parse(JSON.stringify({format: "jsengine-scene", version: 1}))).toThrow(`${LABEL}: format must be "${SPRITE_ANIMATION_FILE_FORMAT}", got "jsengine-scene"`);
        expect(parse(JSON.stringify({format: SPRITE_ANIMATION_FILE_FORMAT, version: "1"}))).toThrow(`${LABEL}: version must be a whole number, got "1"`);
        expect(parse(JSON.stringify({format: SPRITE_ANIMATION_FILE_FORMAT, version: NEWER_VERSION})))
            .toThrow(`${LABEL}: version ${NEWER_VERSION} is newer than the supported version ${SPRITE_ANIMATION_FILE_VERSION}`);
    });

    test("source errors name the key", () => {
        expect(failure({clips: [SPIN]})).toThrow(`${LABEL}: source must be an object with either "sheet" or "images", got nothing`);
        expect(failure({source: {...SHEET, images: ["a.png"]}, clips: [SPIN]})).toThrow(`${LABEL}: source must be an object with either "sheet" or "images"`);
        expect(failure({source: {...SHEET, sheet: ""}, clips: [SPIN]})).toThrow(`${LABEL}: source.sheet must be a non-empty path, got ""`);
        expect(failure({source: {...SHEET, frameWidth: 0}, clips: [SPIN]})).toThrow(`${LABEL}: source.frameWidth must be a whole number >= 1, got 0`);
        expect(failure({source: {...SHEET, frameHeight: 2.5}, clips: [SPIN]})).toThrow(`${LABEL}: source.frameHeight must be a whole number >= 1, got 2.5`);
        expect(failure({source: {...SHEET, spacing: -1}, clips: [SPIN]})).toThrow(`${LABEL}: source.spacing must be a whole number >= 0, got -1`);
        expect(failure({source: {...SHEET, margin: "1"}, clips: [SPIN]})).toThrow(`${LABEL}: source.margin must be a whole number >= 0, got "1"`);
        expect(failure({source: {images: []}, clips: [SPIN]})).toThrow(`${LABEL}: source.images must be a non-empty array of paths, got []`);
        expect(failure({source: {images: ["a.png", 3]}, clips: [SPIN]})).toThrow(`${LABEL}: source.images[1] must be a non-empty path, got 3`);
    });

    test("regions source errors name the key", () => {
        const withRegions = (regions: unknown) => failure({source: {...REGIONS, regions}, clips: [SPIN]});
        const [first] = REGIONS.regions;
        expect(failure({source: {...REGIONS, frameWidth: 8}, clips: [SPIN]}))
            .toThrow(`${LABEL}: source must be a sheet with either "regions" or "frameWidth" and "frameHeight", not both`);
        expect(failure({source: {...REGIONS, spacing: 0}, clips: [SPIN]})).toThrow(`${LABEL}: source must be a sheet with either "regions" or "frameWidth" and "frameHeight", not both`);
        expect(failure({source: {images: ["a.png"], regions: REGIONS.regions}, clips: [SPIN]})).toThrow(`${LABEL}: source must be an object with either "sheet" or "images"`);
        expect(failure({source: {regions: REGIONS.regions}, clips: [SPIN]})).toThrow(`${LABEL}: source must be an object with either "sheet" or "images"`);
        expect(failure({source: {...REGIONS, sheet: ""}, clips: [SPIN]})).toThrow(`${LABEL}: source.sheet must be a non-empty path, got ""`);
        expect(withRegions([])).toThrow(`${LABEL}: source.regions must be a non-empty array of regions, got []`);
        expect(withRegions({x: 0})).toThrow(`${LABEL}: source.regions must be a non-empty array of regions, got {"x":0}`);
        expect(withRegions([first, "frame"])).toThrow(`${LABEL}: source.regions[1] must be an object, got "frame"`);
        expect(withRegions([{...first, x: -1}])).toThrow(`${LABEL}: source.regions[0].x must be a whole number >= 0, got -1`);
        expect(withRegions([first, {...first, y: 1.5}])).toThrow(`${LABEL}: source.regions[1].y must be a whole number >= 0, got 1.5`);
        expect(withRegions([{...first, width: 0}])).toThrow(`${LABEL}: source.regions[0].width must be a whole number >= 1, got 0`);
        expect(withRegions([{x: 0, y: 0, width: 1}])).toThrow(`${LABEL}: source.regions[0].height must be a whole number >= 1, got nothing`);
    });

    test("clip errors name the clip and key", () => {
        const withClips = (...clips: unknown[]) => failure({source: SHEET, clips});
        expect(failure({source: SHEET, clips: []})).toThrow(`${LABEL}: clips must be a non-empty array of clips, got []`);
        expect(failure({source: SHEET})).toThrow(`${LABEL}: clips must be a non-empty array of clips, got nothing`);
        expect(withClips(SPIN, "walk")).toThrow(`${LABEL}: clips[1] must be an object, got "walk"`);
        expect(withClips({...SPIN, name: ""})).toThrow(`${LABEL}: clips[0].name must be a non-empty string, got ""`);
        expect(withClips(SPIN, {...SPIN})).toThrow(`${LABEL}: clips[1].name must be a name no earlier clip uses, got "spin"`);
        expect(withClips({...SPIN, frames: []})).toThrow(`${LABEL}: clips[0].frames must be a non-empty array of whole numbers >= 0, got []`);
        expect(withClips({...SPIN, frames: [0, -1]})).toThrow(`${LABEL}: clips[0].frames must be a non-empty array of whole numbers >= 0`);
        expect(withClips({...SPIN, frames: [0, 1.5]})).toThrow(`${LABEL}: clips[0].frames must be a non-empty array of whole numbers >= 0`);
        expect(withClips(SPIN, {...SPIN, name: "walk", frameMs: 0})).toThrow(`${LABEL}: clips[1].frameMs must be a finite number > 0, got 0`);
        expect(withClips({...SPIN, frameMs: "Infinity"})).toThrow(`${LABEL}: clips[0].frameMs must be a finite number > 0, got "Infinity"`);
        expect(withClips({name: "spin", frames: [0], loop: "Loop"})).toThrow(`${LABEL}: clips[0] must be a clip with exactly one of "frameMs" or "frameDurationsMs"`);
        expect(withClips({...SPIN, frameDurationsMs: [100, 100, 100, 100]})).toThrow(`${LABEL}: clips[0] must be a clip with exactly one of "frameMs" or "frameDurationsMs"`);
        expect(withClips({...SPIN_TIMED, frameDurationsMs: [100, 100]}))
            .toThrow(`${LABEL}: clips[0].frameDurationsMs must be an array of 4 finite numbers > 0, one per frame, got [100,100]`);
        expect(withClips({...SPIN_TIMED, frameDurationsMs: [100, 100, -5, 100]})).toThrow(`${LABEL}: clips[0].frameDurationsMs must be an array of 4 finite numbers > 0`);
        expect(withClips({...SPIN, loop: "Forever"})).toThrow(`${LABEL}: clips[0].loop must be one of "Once", "Loop", "PingPong", got "Forever"`);
        expect(withClips({...SPIN, loop: "toString"})).toThrow(`${LABEL}: clips[0].loop must be one of "Once", "Loop", "PingPong", got "toString"`);
        expect(withClips({...SPIN, loop: undefined})).toThrow(`${LABEL}: clips[0].loop must be one of "Once", "Loop", "PingPong", got nothing`);
        expect(withClips({...SPIN, flipX: "yes"})).toThrow(`${LABEL}: clips[0].flipX must be true or false, got "yes"`);
    });
});
