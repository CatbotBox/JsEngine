import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {World} from "../core";
import {TextSprite} from "../rendering/textSprite";
import {ComponentSchemaRegistry} from "../scene/componentSchemaRegistry";
import {registerEngineComponentSchemas} from "../scene/engineComponentSchemas";
import {platformSceneAssetLoader} from "../scene/sceneAssets";
import type {SceneAssetLoader} from "../scene/sceneAssets";
import {parseSceneDocument} from "../scene/sceneDocument";
import {serializeWorld} from "../scene/sceneSerialization";
import {deserializeInto} from "../scene/sceneDeserialization";
import {TEXT_ANIMATION_ASSET_TYPE, TEXT_ANIMATION_ASSET_TYPE_NAME} from "./textAnimationAssetType";
import {TEXT_ANIMATION_FILE_FORMAT, TEXT_ANIMATION_FILE_VERSION} from "./textAnimationFile";
import {TextAnimation} from "./textAnimation";
import {TextSpriteAnimator} from "./textSpriteAnimator";

const ANIMATION_PATH = "text/flag.textanim.json";
const BROKEN_PATH = "text/broken.textanim.json";
const FRAMES = [["|>"], ["|="], ["|-"]];
const HALF_SPEED_BACKWARD = -0.5;
const SAVED_TIME_MS = 30;

function animationFileText(fields: object): string {
    return JSON.stringify({format: TEXT_ANIMATION_FILE_FORMAT, version: TEXT_ANIMATION_FILE_VERSION, ...fields});
}

function memoryPlatform(): MemoryPlatform {
    return new MemoryPlatform({files: {
        [ANIMATION_PATH]: animationFileText({frames: FRAMES, clips: [
            {name: "wave", frames: [0, 1, 2], frameDurationsMs: [100, 50, 200], loop: "Loop"},
            {name: "flap", frames: [2, 1], frameMs: 60, loop: "PingPong"},
        ]}),
        [BROKEN_PATH]: animationFileText({frames: FRAMES, clips: [{name: "far", frames: [0, 3], frameMs: 60, loop: "Loop"}]}),
    }});
}

function loaderOf(platform: MemoryPlatform): SceneAssetLoader {
    return platformSceneAssetLoader({files: platform.files, inflate: platform.inflate});
}

describe("the textAnimation asset type", () => {
    test("loads frames and clips from a .textanim.json, keeping the path", () => {
        const animation = TEXT_ANIMATION_ASSET_TYPE.load(ANIMATION_PATH, loaderOf(memoryPlatform()));
        expect(TEXT_ANIMATION_ASSET_TYPE.isAsset(animation)).toBe(true);
        expect(TEXT_ANIMATION_ASSET_TYPE.isAsset(FRAMES)).toBe(false);
        expect(animation.sourcePath).toBe(ANIMATION_PATH);
        expect(TEXT_ANIMATION_ASSET_TYPE.pathOf(animation)).toBe(ANIMATION_PATH);
        expect(TEXT_ANIMATION_ASSET_TYPE.referencedAssets).toBeUndefined();
        expect(animation.clipNames).toEqual(["wave", "flap"]);
        const wave = animation.clipNamed("wave")!;
        expect(wave.frames).toEqual(FRAMES);
        expect(wave.frameDurationsMs).toEqual([100, 50, 200]);
        expect(animation.clipNamed("flap")!.frameDurationsMs).toEqual([60, 60]);
    });

    test("clips that use the same frame share one frozen array", () => {
        const animation = TEXT_ANIMATION_ASSET_TYPE.load(ANIMATION_PATH, loaderOf(memoryPlatform()));
        const wave = animation.clipNamed("wave")!, flap = animation.clipNamed("flap")!;
        expect(flap.frames[0]).toBe(wave.frames[2]);
        expect(flap.frames[1]).toBe(wave.frames[1]);
        expect(Object.isFrozen(wave.frames[0])).toBe(true);
    });

    test("a second load through the same loader returns the same instance", () => {
        const loader = loaderOf(memoryPlatform());
        expect(TEXT_ANIMATION_ASSET_TYPE.load(ANIMATION_PATH, loader)).toBe(TEXT_ANIMATION_ASSET_TYPE.load(ANIMATION_PATH, loader));
    });

    test("a frame index past the frames throws naming the file", () => {
        expect(() => TEXT_ANIMATION_ASSET_TYPE.load(BROKEN_PATH, loaderOf(memoryPlatform())))
            .toThrow(`Text animation "${BROKEN_PATH}": clip "far" uses frame 3, but the file has 3 frames`);
    });

    test("a scene saves TextSpriteAnimator.animation as its path and loads it back", () => {
        const platform = memoryPlatform();
        const loader = loaderOf(platform);
        const registry = new ComponentSchemaRegistry();
        registerEngineComponentSchemas(registry);
        expect(registry.assetType(TEXT_ANIMATION_ASSET_TYPE_NAME)).toBe(TEXT_ANIMATION_ASSET_TYPE);
        const animation = TEXT_ANIMATION_ASSET_TYPE.load(ANIMATION_PATH, loader);
        const animator = new TextSpriteAnimator(animation, "flap");
        animator.speed = HALF_SPEED_BACKWARD;
        animator.playing = false;
        animator.timeMs = SAVED_TIME_MS;
        const source = new World({platform});
        source.entityManager.createEntity("flag", [new TextSprite(), animator]);
        const saved = serializeWorld(source, registry);
        expect(saved.document.entities[0].components.TextSpriteAnimator).toEqual({animation: {path: ANIMATION_PATH}, clip: "flap", speed: HALF_SPEED_BACKWARD, playing: false, timeMs: SAVED_TIME_MS});
        const target = new World({platform});
        const loaded = deserializeInto(target, registry, parseSceneDocument(JSON.stringify(saved.document)), {assets: loader});
        const restored = target.entityManager.getComponent<TextSpriteAnimator>(loaded.entities[0], TextSpriteAnimator)!;
        expect(restored.animation).toBe(animation);
        expect(restored.animation).toBeInstanceOf(TextAnimation);
        expect([restored.clip, restored.speed, restored.playing, restored.timeMs]).toEqual(["flap", HALF_SPEED_BACKWARD, false, SAVED_TIME_MS]);
        expect(serializeWorld(target, registry).document).toEqual(saved.document);
    });
});
