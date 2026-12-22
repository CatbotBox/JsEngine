import type {AssetType} from "../../scene/assetTypes";
import {decodeBase64, encodeBase64} from "../../scene/base64";
import {SPRITE_IMAGE_ASSET_TYPE_NAME} from "../../scene/fieldSchema";
import {fieldValueError} from "../../scene/fieldValueError";
import type {FieldDecodeContext, FieldEncodeContext} from "../../scene/fieldValueCodec";
import type {SceneAssetLoader} from "../../scene/sceneAssets";
import type {SceneJsonObject} from "../../scene/sceneDocument";
import {decodePixelsPerUnit, pixelsPerUnitMember} from "./pixelsPerUnit";
import {SpriteImage} from "./spriteImage";
import {spriteImageSidecarPathOf} from "./spriteImageSidecar";
import {
    decodeSpritePatternJson,
    encodeSpritePatternJson,
    isSpritePatternFile,
    isSpritePatternJson,
    parseSpritePatternFile,
    SPRITE_PATTERN_FILE_SUFFIX,
    spritePatternFieldType,
} from "./spritePatternFile";

const IMAGE_FILE_SUFFIXES: readonly string[] = [".png", ".jpg", ".jpeg", ".ppm", SPRITE_PATTERN_FILE_SUFFIX];
const RGBA_BYTES_PER_PIXEL = 4;
const NO_SIDECAR_FILES: readonly string[] = [];
const PATTERN_CACHE_KEY_PREFIX = "pattern:";

function inlineSpriteImageText(image: SpriteImage, context: FieldEncodeContext): string {
    const cache = context.inlineSpriteImageEncodings;
    const cached = cache?.get(image);
    if (cached !== undefined) return cached;
    const text = encodeBase64(image.rgba);
    cache?.set(image, text);
    return text;
}

function encodeInlineSpriteImage(image: SpriteImage, context: FieldEncodeContext): SceneJsonObject {
    if (image.pattern !== undefined) return encodeSpritePatternJson(image.pattern);
    return {width: image.sizeX, height: image.sizeY, rgbaBase64: inlineSpriteImageText(image, context), ...pixelsPerUnitMember(image.pixelsPerUnit)};
}

function imageExtentOf(json: SceneJsonObject, key: string, path: string): number {
    const extent = json[key];
    if (typeof extent !== "number" || !Number.isSafeInteger(extent) || extent < 0) throw fieldValueError(`${path}.${key}`, "a whole number >= 0", extent);
    return extent;
}

function decodeInlinePixels(json: SceneJsonObject, context: FieldDecodeContext, path: string): SpriteImage {
    const width = imageExtentOf(json, "width", path);
    const height = imageExtentOf(json, "height", path);
    const text = json.rgbaBase64;
    if (typeof text !== "string") throw fieldValueError(`${path}.rgbaBase64`, "base64 RGBA bytes", text);
    const pixelsPerUnit = decodePixelsPerUnit(json, (key, expectation, actual) => fieldValueError(`${path}.${key}`, expectation, actual));
    const cacheKey = `${width}x${height}@${pixelsPerUnit}:${text}`;
    const cached = context.inlineSpriteImages?.get(cacheKey);
    if (cached !== undefined) return cached;
    let rgba: Uint8Array;
    try {
        rgba = decodeBase64(text);
    } catch (error) {
        throw new Error(`Scene field ${path}.rgbaBase64: ${error instanceof Error ? error.message : String(error)}`);
    }
    const expectedBytes = width * height * RGBA_BYTES_PER_PIXEL;
    if (rgba.length !== expectedBytes) {
        throw new Error(`Scene field ${path}.rgbaBase64: expected ${expectedBytes} bytes for ${width}x${height}, got ${rgba.length}`);
    }
    const image = SpriteImage.fromPixels(width, height, rgba, pixelsPerUnit);
    context.inlineSpriteImages?.set(cacheKey, image);
    return image;
}

function decodeInlinePattern(json: SceneJsonObject, context: FieldDecodeContext, path: string): SpriteImage {
    const pattern = decodeSpritePatternJson(json, (key, expectation, actual) => fieldValueError(`${path}.${key}`, expectation, actual));
    const cacheKey = PATTERN_CACHE_KEY_PREFIX + JSON.stringify(encodeSpritePatternJson(pattern));
    const cached = context.inlineSpriteImages?.get(cacheKey);
    if (cached !== undefined) return cached;
    const image = SpriteImage.fromPatternSource(pattern);
    context.inlineSpriteImages?.set(cacheKey, image);
    return image;
}

function decodeInlineSpriteImage(json: SceneJsonObject, context: FieldDecodeContext, path: string): SpriteImage {
    return isSpritePatternJson(json) ? decodeInlinePattern(json, context, path) : decodeInlinePixels(json, context, path);
}

function loadPatternFile(path: string, loader: SceneAssetLoader): SpriteImage {
    return loader.loadCached(SPRITE_IMAGE_ASSET_TYPE_NAME, path, () => SpriteImage.fromPatternSource(parseSpritePatternFile(loader.loadText(path), path), path));
}

export const SPRITE_IMAGE_ASSET_TYPE: AssetType<SpriteImage> = {
    name: SPRITE_IMAGE_ASSET_TYPE_NAME,
    valueName: "SpriteImage",
    fileSuffixes: IMAGE_FILE_SUFFIXES,
    inline: {
        expectation: `{"width", "height", "rgbaBase64"}, {"rows", "palette"}`,
        editableStruct: spritePatternFieldType,
        matches: json => json.rgbaBase64 !== undefined || isSpritePatternJson(json),
        encode: encodeInlineSpriteImage,
        decode: decodeInlineSpriteImage,
    },
    isAsset: (value): value is SpriteImage => value instanceof SpriteImage,
    load: (path, loader) => isSpritePatternFile(path) ? loadPatternFile(path, loader) : SpriteImage.fromFile(path, loader.loadOptions),
    sidecarFiles: path => isSpritePatternFile(path) ? NO_SIDECAR_FILES : [spriteImageSidecarPathOf(path)],
    pathOf: image => image.sourcePath,
};
