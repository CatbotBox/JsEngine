import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {World} from "../core";
import {SpriteImage} from "../rendering/2d/spriteImage";
import {SPRITE_IMAGE_ASSET_TYPE} from "../rendering/2d/spriteImageAssetType";
import {SPRITE_PATTERN_FILE_FORMAT, SPRITE_PATTERN_FILE_VERSION} from "../rendering/2d/spritePatternFile";
import {Sprite} from "../rendering/2d/sprite";
import type {AssetType} from "../scene/assetTypes";
import {ComponentSchemaRegistry} from "../scene/componentSchemaRegistry";
import {registerEngineComponentSchemas} from "../scene/engineComponentSchemas";
import {SPRITE_IMAGE_ASSET_TYPE_NAME} from "../scene/fieldSchema";
import {platformSceneAssetLoader} from "../scene/sceneAssets";
import type {SceneAssetLoader} from "../scene/sceneAssets";
import {parseSceneDocument} from "../scene/sceneDocument";
import {serializeWorld} from "../scene/sceneSerialization";
import {deserializeInto} from "../scene/sceneDeserialization";
import {SPRITE_ANIMATION_FILE_FORMAT, SPRITE_ANIMATION_FILE_VERSION} from "./spriteAnimationFile";
import {SPRITE_ANIMATION_ASSET_TYPE, SPRITE_ANIMATION_ASSET_TYPE_NAME} from "./spriteAnimationAssetType";
import {ANIMATION_CLIP_TYPE_NAME} from "./spriteAnimationSchemas";
import {SpriteAnimator} from "./spriteAnimator";

const SHEET_PATH = "sprites/coin.pattern.json";
const ANIMATION_PATH = "sprites/coin.spriteanim.json";
const LIST_PATH = "sprites/blink.spriteanim.json";
const OUT_OF_RANGE_PATH = "sprites/broken.spriteanim.json";
const EMPTY_SHEET_PATH = "sprites/tiny.spriteanim.json";
const OPEN_PATH = "sprites/open.pattern.json";
const SHUT_PATH = "sprites/shut.pattern.json";
const SHEET_ROWS = [".......", ".ab.cd.", ".......", ".ef.gh.", "......."];
const PALETTE: Readonly<Record<string, number>> = {a: 0x100000, b: 0x200000, c: 0x300000, d: 0x400000, e: 0x500000, f: 0x600000, g: 0x700000, h: 0x800000};
const HALF_SPEED_BACKWARD = -0.5;
const SAVED_TIME_MS = 30;

function patternFileText(rows: readonly string[]): string {
    const palette = Object.keys(PALETTE).map(char => ({char, rgb: `#${PALETTE[char].toString(16).padStart(6, "0")}`}));
    return JSON.stringify({format: SPRITE_PATTERN_FILE_FORMAT, version: SPRITE_PATTERN_FILE_VERSION, rows, palette});
}

function animationFileText(source: object, clips: readonly object[]): string {
    return JSON.stringify({format: SPRITE_ANIMATION_FILE_FORMAT, version: SPRITE_ANIMATION_FILE_VERSION, source, clips});
}

const SHEET_SOURCE = {sheet: SHEET_PATH, frameWidth: 2, frameHeight: 1, spacing: 1, margin: 1};

function memoryPlatform(): MemoryPlatform {
    return new MemoryPlatform({files: {
        [SHEET_PATH]: patternFileText(SHEET_ROWS),
        [OPEN_PATH]: patternFileText(["ab"]),
        [SHUT_PATH]: patternFileText(["hh"]),
        [ANIMATION_PATH]: animationFileText(SHEET_SOURCE, [
            {name: "spin", frames: [0, 1, 2, 3], frameMs: 100, loop: "Loop"},
            {name: "left", frames: [1, 3], frameDurationsMs: [50, 70], loop: "PingPong", flipX: true},
            {name: "right", frames: [3, 1], frameMs: 60, loop: "Once"},
            {name: "leftAgain", frames: [3], frameMs: 60, loop: "Once", flipX: true},
        ]),
        [LIST_PATH]: animationFileText({images: [OPEN_PATH, SHUT_PATH]}, [{name: "blink", frames: [0, 1, 0], frameMs: 200, loop: "Loop"}]),
        [OUT_OF_RANGE_PATH]: animationFileText(SHEET_SOURCE, [{name: "spin", frames: [0, 1], frameMs: 100, loop: "Loop"}, {name: "far", frames: [2, 4], frameMs: 100, loop: "Loop"}]),
        [EMPTY_SHEET_PATH]: animationFileText({sheet: SHEET_PATH, frameWidth: 8, frameHeight: 1}, [{name: "spin", frames: [0], frameMs: 100, loop: "Loop"}]),
    }});
}

function loaderOf(platform: MemoryPlatform): SceneAssetLoader {
    return platformSceneAssetLoader({files: platform.files, inflate: platform.inflate});
}

function pixelsOf(rows: readonly string[]): number[] {
    return [...SpriteImage.fromPattern(rows, PALETTE).rgba];
}

describe("the spriteAnimation asset type", () => {
    test("a sheet is sliced row-major past its margin and spacing", () => {
        const animation = SPRITE_ANIMATION_ASSET_TYPE.load(ANIMATION_PATH, loaderOf(memoryPlatform()));
        expect(animation.sourcePath).toBe(ANIMATION_PATH);
        expect(SPRITE_ANIMATION_ASSET_TYPE.pathOf(animation)).toBe(ANIMATION_PATH);
        expect(animation.clipNames).toEqual(["spin", "left", "right", "leftAgain"]);
        const spin = animation.clipNamed("spin")!;
        expect(spin.frames.map(frame => [frame.sizeX, frame.sizeY])).toEqual([[2, 1], [2, 1], [2, 1], [2, 1]]);
        expect(spin.frames.map(frame => [...frame.rgba])).toEqual([pixelsOf(["ab"]), pixelsOf(["cd"]), pixelsOf(["ef"]), pixelsOf(["gh"])]);
        expect(spin.frameDurationsMs).toEqual([100, 100, 100, 100]);
    });

    test("a flipX clip shows mirrored frames, and each frame and mirrored frame is made once and shared", () => {
        const animation = SPRITE_ANIMATION_ASSET_TYPE.load(ANIMATION_PATH, loaderOf(memoryPlatform()));
        const spin = animation.clipNamed("spin")!, left = animation.clipNamed("left")!, right = animation.clipNamed("right")!, leftAgain = animation.clipNamed("leftAgain")!;
        expect(left.frames.map(frame => [...frame.rgba])).toEqual([pixelsOf(["dc"]), pixelsOf(["hg"])]);
        expect(left.frameDurationsMs).toEqual([50, 70]);
        expect(right.frames[0]).toBe(spin.frames[3]);
        expect(right.frames[1]).toBe(spin.frames[1]);
        expect(leftAgain.frames[0]).toBe(left.frames[1]);
    });

    test("an image list uses the loaded images as frames", () => {
        const loader = loaderOf(memoryPlatform());
        const blink = SPRITE_ANIMATION_ASSET_TYPE.load(LIST_PATH, loader).clipNamed("")!;
        const open = SPRITE_IMAGE_ASSET_TYPE.load(OPEN_PATH, loader), shut = SPRITE_IMAGE_ASSET_TYPE.load(SHUT_PATH, loader);
        expect(blink.frames).toEqual([open, shut, open]);
        expect(blink.frames[0]).toBe(open);
        expect(blink.frames[1]).toBe(shut);
    });

    test("a second load through the same loader returns the same instance", () => {
        const loader = loaderOf(memoryPlatform());
        expect(SPRITE_ANIMATION_ASSET_TYPE.load(ANIMATION_PATH, loader)).toBe(SPRITE_ANIMATION_ASSET_TYPE.load(ANIMATION_PATH, loader));
    });

    test("a frame index past the source, or a sheet too small for one frame, throws naming the file", () => {
        const loader = loaderOf(memoryPlatform());
        expect(() => SPRITE_ANIMATION_ASSET_TYPE.load(OUT_OF_RANGE_PATH, loader))
            .toThrow(`Sprite animation "${OUT_OF_RANGE_PATH}": clip "far" uses frame 4, but the source has 4 frames`);
        expect(() => SPRITE_ANIMATION_ASSET_TYPE.load(EMPTY_SHEET_PATH, loader))
            .toThrow(`Sprite animation "${EMPTY_SHEET_PATH}": the 7x5 sheet "${SHEET_PATH}" holds no 8x1 frame with margin 0 and spacing 0`);
    });

    test("referencedAssets lists the sheet or the image list as sprite images", () => {
        const files = memoryPlatform().files;
        expect(SPRITE_ANIMATION_ASSET_TYPE.referencedAssets!(ANIMATION_PATH, files)).toEqual([{kind: SPRITE_IMAGE_ASSET_TYPE_NAME, path: SHEET_PATH}]);
        expect(SPRITE_ANIMATION_ASSET_TYPE.referencedAssets!(LIST_PATH, files)).toEqual([
            {kind: SPRITE_IMAGE_ASSET_TYPE_NAME, path: OPEN_PATH},
            {kind: SPRITE_IMAGE_ASSET_TYPE_NAME, path: SHUT_PATH},
        ]);
    });

    test("registering an asset type whose referencedAssets is not a function throws", () => {
        const registry = new ComponentSchemaRegistry();
        const broken = {...SPRITE_ANIMATION_ASSET_TYPE, name: "brokenAnimation", referencedAssets: "sheet"} as unknown as AssetType;
        expect(() => registry.registerAssetType(broken)).toThrow(`ComponentSchemaRegistry: the asset type "brokenAnimation" has a referencedAssets that is not a function`);
    });

    test("a scene saves SpriteAnimator.animation as its path and loads it back", () => {
        const platform = memoryPlatform();
        const loader = loaderOf(platform);
        const registry = new ComponentSchemaRegistry();
        registerEngineComponentSchemas(registry);
        expect(registry.assetType(SPRITE_ANIMATION_ASSET_TYPE_NAME)).toBe(SPRITE_ANIMATION_ASSET_TYPE);
        const clipFields = ["SpriteAnimator", "TextSpriteAnimator"].map(name => registry.byName(name)?.fields.find(field => field.key === "clip"));
        const clipField = {key: "clip", kind: "string", nullable: false, typeName: ANIMATION_CLIP_TYPE_NAME};
        expect(clipFields).toEqual([clipField, clipField]);
        const animation = SPRITE_ANIMATION_ASSET_TYPE.load(ANIMATION_PATH, loader);
        const animator = new SpriteAnimator(animation, "left");
        animator.speed = HALF_SPEED_BACKWARD;
        animator.playing = false;
        animator.timeMs = SAVED_TIME_MS;
        const source = new World({platform});
        source.entityManager.createEntity("coin", [new Sprite(), animator]);
        const saved = serializeWorld(source, registry);
        expect(saved.document.entities[0].components.SpriteAnimator).toEqual({animation: {path: ANIMATION_PATH}, clip: "left", speed: HALF_SPEED_BACKWARD, playing: false, timeMs: SAVED_TIME_MS});
        const target = new World({platform});
        const loaded = deserializeInto(target, registry, parseSceneDocument(JSON.stringify(saved.document)), {assets: loader});
        const restored = target.entityManager.getComponent<SpriteAnimator>(loaded.entities[0], SpriteAnimator)!;
        expect(restored.animation).toBe(animation);
        expect([restored.clip, restored.speed, restored.playing, restored.timeMs]).toEqual(["left", HALF_SPEED_BACKWARD, false, SAVED_TIME_MS]);
        expect(serializeWorld(target, registry).document).toEqual(saved.document);
    });
});
