import type {DocumentMigrations} from "../scene/documentMigrations";
import {isSceneJsonObject} from "../scene/sceneDocument";
import type {SceneJsonObject} from "../scene/sceneDocument";
import {
    decodedFrameClips,
    frameAnimationFileErrorOf,
    frameAnimationFileText,
    isNonEmptyString,
    isWholeAtLeast,
    migrateFrameAnimationJson,
} from "./frameClipFile";
import type {FileErrorOf, FrameAnimationFileKind, FrameClipSource} from "./frameClipFile";

export const SPRITE_ANIMATION_FILE_FORMAT = "jsengine-sprite-animation";
export const SPRITE_ANIMATION_FILE_VERSION = 1;
export const SPRITE_ANIMATION_FILE_SUFFIX = ".spriteanim.json";
export const SPRITE_ANIMATION_FILE_MIGRATIONS: DocumentMigrations = {currentVersion: SPRITE_ANIMATION_FILE_VERSION, steps: []};

export interface SpriteSheetSource {
    readonly sheet: string;
    readonly frameWidth: number;
    readonly frameHeight: number;
    readonly spacing: number;
    readonly margin: number;
}

export interface SpriteImageListSource {
    readonly images: readonly string[];
}

export type SpriteAnimationFramesSource = SpriteSheetSource | SpriteImageListSource;

export interface SpriteAnimationClipSource extends FrameClipSource {
    readonly flipX: boolean;
}

export interface SpriteAnimationSource {
    readonly source: SpriteAnimationFramesSource;
    readonly clips: readonly SpriteAnimationClipSource[];
}

const SPRITE_ANIMATION_FILE_KIND: FrameAnimationFileKind = {
    label: "Sprite animation",
    format: SPRITE_ANIMATION_FILE_FORMAT,
    migrations: SPRITE_ANIMATION_FILE_MIGRATIONS,
};

const SOURCE_KEY = "source";
const CLIPS_KEY = "clips";
const SHEET_KEY = "sheet";
const IMAGES_KEY = "images";
const FRAME_WIDTH_KEY = "frameWidth";
const FRAME_HEIGHT_KEY = "frameHeight";
const SPACING_KEY = "spacing";
const MARGIN_KEY = "margin";
const FLIP_X_KEY = "flipX";
const DEFAULT_SHEET_GAP = 0;
const DEFAULT_FLIP_X = false;
const MIN_FRAME_EXTENT = 1;
const MIN_SHEET_GAP = 0;

function wholeAtLeast(json: SceneJsonObject, key: string, keyPath: string, min: number, errorOf: FileErrorOf): number {
    const value = json[key];
    if (!isWholeAtLeast(value, min)) throw errorOf(keyPath, `a whole number >= ${min}`, value);
    return value;
}

function optionalGap(json: SceneJsonObject, key: string, keyPath: string, errorOf: FileErrorOf): number {
    return json[key] === undefined ? DEFAULT_SHEET_GAP : wholeAtLeast(json, key, keyPath, MIN_SHEET_GAP, errorOf);
}

function decodedSheet(json: SceneJsonObject, errorOf: FileErrorOf): SpriteSheetSource {
    const sheet = json[SHEET_KEY];
    if (!isNonEmptyString(sheet)) throw errorOf(`${SOURCE_KEY}.${SHEET_KEY}`, "a non-empty path", sheet);
    return {
        sheet,
        frameWidth: wholeAtLeast(json, FRAME_WIDTH_KEY, `${SOURCE_KEY}.${FRAME_WIDTH_KEY}`, MIN_FRAME_EXTENT, errorOf),
        frameHeight: wholeAtLeast(json, FRAME_HEIGHT_KEY, `${SOURCE_KEY}.${FRAME_HEIGHT_KEY}`, MIN_FRAME_EXTENT, errorOf),
        spacing: optionalGap(json, SPACING_KEY, `${SOURCE_KEY}.${SPACING_KEY}`, errorOf),
        margin: optionalGap(json, MARGIN_KEY, `${SOURCE_KEY}.${MARGIN_KEY}`, errorOf),
    };
}

function decodedImageList(json: SceneJsonObject, errorOf: FileErrorOf): SpriteImageListSource {
    const images = json[IMAGES_KEY];
    const key = `${SOURCE_KEY}.${IMAGES_KEY}`;
    if (!Array.isArray(images) || images.length === 0) throw errorOf(key, "a non-empty array of paths", images);
    images.forEach((image, index) => {
        if (!isNonEmptyString(image)) throw errorOf(`${key}[${index}]`, "a non-empty path", image);
    });
    return {images: images as string[]};
}

function decodedFramesSource(json: unknown, errorOf: FileErrorOf): SpriteAnimationFramesSource {
    const expectation = `an object with either "${SHEET_KEY}" or "${IMAGES_KEY}"`;
    if (!isSceneJsonObject(json)) throw errorOf(SOURCE_KEY, expectation, json);
    const hasSheet = json[SHEET_KEY] !== undefined, hasImages = json[IMAGES_KEY] !== undefined;
    if (hasSheet === hasImages) throw errorOf(SOURCE_KEY, expectation, json);
    return hasSheet ? decodedSheet(json, errorOf) : decodedImageList(json, errorOf);
}

function decodedFlipX(json: SceneJsonObject, key: string, errorOf: FileErrorOf): boolean {
    const flipX = json[FLIP_X_KEY];
    if (flipX === undefined) return DEFAULT_FLIP_X;
    if (typeof flipX !== "boolean") throw errorOf(`${key}.${FLIP_X_KEY}`, "true or false", flipX);
    return flipX;
}

function withFlipX(clip: FrameClipSource, json: SceneJsonObject, key: string, errorOf: FileErrorOf): SpriteAnimationClipSource {
    return {...clip, flipX: decodedFlipX(json, key, errorOf)};
}

export function isSpriteAnimationFile(path: string): boolean {
    return path.toLowerCase().endsWith(SPRITE_ANIMATION_FILE_SUFFIX);
}

export function migrateSpriteAnimationJson(source: unknown, path?: string): SceneJsonObject {
    return migrateFrameAnimationJson(SPRITE_ANIMATION_FILE_KIND, source, path);
}

export function parseSpriteAnimationFile(source: unknown, path?: string): SpriteAnimationSource {
    const migrated = migrateSpriteAnimationJson(source, path);
    const errorOf = frameAnimationFileErrorOf(SPRITE_ANIMATION_FILE_KIND, path);
    return {
        source: decodedFramesSource(migrated[SOURCE_KEY], errorOf),
        clips: decodedFrameClips(migrated[CLIPS_KEY], errorOf, (clip, json, key) => withFlipX(clip, json, key, errorOf)),
    };
}

export function spriteAnimationFileText(document: SceneJsonObject): string {
    return frameAnimationFileText(document);
}

export function spriteAnimationImagePaths(source: SpriteAnimationSource): string[] {
    const frames = source.source;
    return SHEET_KEY in frames ? [frames.sheet] : [...frames.images];
}
