import {describe, expect, test} from "../../testing/harness";
import {MemoryPlatform} from "../../testing/memoryPlatform";
import {deflate} from "../../assets/image/deflate";
import {inflate} from "../../assets/image/inflate";
import {encodePng} from "../../assets/image/png";
import {registerBuiltinImageDecoders} from "../../assets/image/builtinDecoders";
import {SPRITE_ANIMATION_FILE_FORMAT, SPRITE_ANIMATION_FILE_VERSION} from "../../animation/spriteAnimationFile";
import {SPRITE_ANIMATION_ASSET_TYPE} from "../../animation/spriteAnimationAssetType";
import {platformSceneAssetLoader} from "../../scene/sceneAssets";
import type {SceneAssetLoader} from "../../scene/sceneAssets";
import {SPRITE_IMAGE_ASSET_TYPE} from "./spriteImageAssetType";
import {
    isSpriteImageSidecarFile,
    parseSpriteImageSidecar,
    serializeSpriteImageSidecar,
    SPRITE_IMAGE_SIDECAR_FORMAT,
    SPRITE_IMAGE_SIDECAR_VERSION,
    spriteImageSidecarPathOf,
} from "./spriteImageSidecar";
import {SPRITE_PATTERN_FILE_FORMAT, SPRITE_PATTERN_FILE_VERSION} from "./spritePatternFile";

const PNG_PATH = "art/glow.png";
const SIDECAR_PATH = "art/glow.png.sprite.json";
const SHEET_PATH = "art/glow.spriteanim.json";
const PATTERN_PATH = "art/ship.pattern.json";
const PIXELS_PER_UNIT = 4;
const SIDE_PX = 8;
const FRAME_PX = 4;
const RGBA_BYTES = 4;
const HALF_CLEAR = 128;

registerBuiltinImageDecoders();

function loaderOf(files: Readonly<Record<string, string | Uint8Array>>): SceneAssetLoader {
    const platform = new MemoryPlatform({files, inflate});
    return platformSceneAssetLoader({files: platform.files, inflate});
}

function glowPng(): Uint8Array {
    return encodePng(SIDE_PX, SIDE_PX, new Uint8Array(SIDE_PX * SIDE_PX * RGBA_BYTES).fill(HALF_CLEAR), deflate);
}

function document(pixelsPerUnit: unknown): string {
    return JSON.stringify({format: SPRITE_IMAGE_SIDECAR_FORMAT, version: SPRITE_IMAGE_SIDECAR_VERSION, pixelsPerUnit});
}

function patternText(members: object): string {
    return JSON.stringify({format: SPRITE_PATTERN_FILE_FORMAT, version: SPRITE_PATTERN_FILE_VERSION, rows: ["##", "##"], palette: [{char: "#", rgb: "#ffffff"}], ...members});
}

const SHEET_TEXT = JSON.stringify({
    format: SPRITE_ANIMATION_FILE_FORMAT,
    version: SPRITE_ANIMATION_FILE_VERSION,
    source: {sheet: PNG_PATH, frameWidth: FRAME_PX, frameHeight: FRAME_PX},
    clips: [{name: "pulse", frames: [0, 1], frameMs: 100, loop: "Loop"}, {name: "back", frames: [2], frameMs: 100, loop: "Once", flipX: true}],
});

describe("sprite image sidecars", () => {
    test("the sidecar sits beside the image, named after it", () => {
        expect(spriteImageSidecarPathOf(PNG_PATH)).toBe(SIDECAR_PATH);
        expect(isSpriteImageSidecarFile("art/Glow.PNG.Sprite.JSON")).toBe(true);
        expect([PNG_PATH, SHEET_PATH, PATTERN_PATH].some(isSpriteImageSidecarFile)).toBe(false);
        expect(SPRITE_IMAGE_ASSET_TYPE.sidecarFiles!(PNG_PATH)).toEqual([SIDECAR_PATH]);
        expect(SPRITE_IMAGE_ASSET_TYPE.sidecarFiles!(PATTERN_PATH)).toEqual([]);
    });

    test("a written sidecar reads back, and leaving pixelsPerUnit out means 1", () => {
        expect(parseSpriteImageSidecar(serializeSpriteImageSidecar({pixelsPerUnit: PIXELS_PER_UNIT}))).toEqual({pixelsPerUnit: PIXELS_PER_UNIT});
        expect(parseSpriteImageSidecar({format: SPRITE_IMAGE_SIDECAR_FORMAT, version: SPRITE_IMAGE_SIDECAR_VERSION})).toEqual({pixelsPerUnit: 1});
    });

    test("a wrong sidecar throws naming the file and the key", () => {
        const label = `Sprite image settings "${SIDECAR_PATH}"`;
        const failure = (source: unknown) => () => parseSpriteImageSidecar(source, SIDECAR_PATH);
        for (const [value, shown] of [["0", "0"], ["-2", "-2"], ["1e999", "null"], [`"4"`, `"4"`], ["null", "null"]]) {
            expect(failure(document(1).replace(`"pixelsPerUnit":1`, `"pixelsPerUnit":${value}`))).toThrow(`${label}: pixelsPerUnit must be a finite number above 0, got ${shown}`);
        }
        expect(failure("{")).toThrow(`${label} is not valid JSON`);
        expect(failure("{}")).toThrow(`${label}: format must be "${SPRITE_IMAGE_SIDECAR_FORMAT}"`);
        expect(failure({format: SPRITE_IMAGE_SIDECAR_FORMAT, version: SPRITE_IMAGE_SIDECAR_VERSION + 1})).toThrow("is newer than the supported version");
    });

    test("a PNG with a sidecar loads at its pixels per unit with its transparency, and one without loads at 1", () => {
        const fine = SPRITE_IMAGE_ASSET_TYPE.load(PNG_PATH, loaderOf({[PNG_PATH]: glowPng(), [SIDECAR_PATH]: document(PIXELS_PER_UNIT)}));
        expect([fine.sizeX, fine.pixelsPerUnit, fine.widthUnits, fine.heightUnits]).toEqual([SIDE_PX, PIXELS_PER_UNIT, 2, 2]);
        expect(fine.rgba[RGBA_BYTES - 1]).toBe(HALF_CLEAR);
        expect(SPRITE_IMAGE_ASSET_TYPE.load(PNG_PATH, loaderOf({[PNG_PATH]: glowPng()})).pixelsPerUnit).toBe(1);
    });

    test("frames and mirrored frames cut from a sheet keep the sheet's pixels per unit", () => {
        const animation = SPRITE_ANIMATION_ASSET_TYPE.load(SHEET_PATH, loaderOf({[PNG_PATH]: glowPng(), [SIDECAR_PATH]: document(PIXELS_PER_UNIT), [SHEET_PATH]: SHEET_TEXT}));
        const frames = ["pulse", "back"].flatMap(name => [...animation.clipNamed(name)!.frames]);
        expect(frames.map(frame => [frame.sizeX, frame.pixelsPerUnit, frame.widthUnits])).toEqual([[FRAME_PX, PIXELS_PER_UNIT, 1], [FRAME_PX, PIXELS_PER_UNIT, 1], [FRAME_PX, PIXELS_PER_UNIT, 1]]);
    });

    test("a pattern file carries pixelsPerUnit itself, and a wrong one throws naming the file", () => {
        const fine = SPRITE_IMAGE_ASSET_TYPE.load(PATTERN_PATH, loaderOf({[PATTERN_PATH]: patternText({pixelsPerUnit: 2})}));
        expect([fine.sizeX, fine.pixelsPerUnit, fine.widthUnits, fine.pattern?.pixelsPerUnit]).toEqual([2, 2, 1, 2]);
        expect(SPRITE_IMAGE_ASSET_TYPE.load(PATTERN_PATH, loaderOf({[PATTERN_PATH]: patternText({})})).pixelsPerUnit).toBe(1);
        expect(() => SPRITE_IMAGE_ASSET_TYPE.load(PATTERN_PATH, loaderOf({[PATTERN_PATH]: patternText({pixelsPerUnit: 0})})))
            .toThrow(`Sprite pattern "${PATTERN_PATH}": pixelsPerUnit must be a finite number above 0, got 0`);
    });
});
