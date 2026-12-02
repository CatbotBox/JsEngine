import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {ComponentSchemaRegistry} from "./componentSchemaRegistry";
import {registerEngineComponentSchemas} from "./engineComponentSchemas";
import {preloadAssetReferences} from "./assetPreload";

const ANIMATION_PATH = "anim/coin.spriteanim.json";
const SHEET_PATH = "sprites/coin.png";
const SPRITE_ANIMATION_KIND = "spriteAnimation";
const FRAME_SIZE = 8;
const FRAME_MS = 100;

const ANIMATION_TEXT = JSON.stringify({
    format: "jsengine-sprite-animation",
    version: 1,
    source: {sheet: SHEET_PATH, frameWidth: FRAME_SIZE, frameHeight: FRAME_SIZE},
    clips: [{name: "spin", frames: [0, 1], frameMs: FRAME_MS, loop: "Loop"}],
});

describe("preloading assets that name other files", () => {
    test("a sprite animation is preloaded first, then the sheet it names", async () => {
        const registry = new ComponentSchemaRegistry();
        registerEngineComponentSchemas(registry);
        const platform = new MemoryPlatform({files: {[ANIMATION_PATH]: ANIMATION_TEXT}});
        const batches: string[][] = [];
        await preloadAssetReferences([{kind: SPRITE_ANIMATION_KIND, path: ANIMATION_PATH}], registry, platform.files, async paths => {
            batches.push([...paths]);
        });
        expect(batches).toEqual([[ANIMATION_PATH], [SHEET_PATH]]);
    });
});
