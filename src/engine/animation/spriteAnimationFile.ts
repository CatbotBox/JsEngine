import {migrateDocumentJson} from "../scene/documentMigrations";
import type {DocumentMigrations} from "../scene/documentMigrations";
import {describeJson, isSceneJsonObject} from "../scene/sceneDocument";
import type {SceneJsonObject} from "../scene/sceneDocument";
import type {LoopMode} from "./loopMode";
import {loopModeSchemaMembers} from "./loopModeSchema";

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

export interface SpriteAnimationClipSource {
    readonly name: string;
    readonly frames: readonly number[];
    readonly frameDurationsMs: readonly number[];
    readonly loop: LoopMode;
    readonly flipX: boolean;
}

export interface SpriteAnimationSource {
    readonly source: SpriteAnimationFramesSource;
    readonly clips: readonly SpriteAnimationClipSource[];
}

const SOURCE_KEY = "source";
const SHEET_KEY = "sheet";
const IMAGES_KEY = "images";
const FRAME_WIDTH_KEY = "frameWidth";
const FRAME_HEIGHT_KEY = "frameHeight";
const SPACING_KEY = "spacing";
const MARGIN_KEY = "margin";
const CLIPS_KEY = "clips";
const NAME_KEY = "name";
const FRAMES_KEY = "frames";
const FRAME_MS_KEY = "frameMs";
const FRAME_DURATIONS_MS_KEY = "frameDurationsMs";
const LOOP_KEY = "loop";
const FLIP_X_KEY = "flipX";
const DEFAULT_SHEET_GAP = 0;
const DEFAULT_FLIP_X = false;
const MIN_FRAME_EXTENT = 1;
const MIN_SHEET_GAP = 0;
const MIN_FRAME_INDEX = 0;
const FILE_TEXT_INDENT_SPACES = 2;
const FILE_TEXT_END = "\n";

type FileErrorOf = (key: string, expectation: string, actual: unknown) => Error;

function fileLabel(path: string | undefined): string {
    return path === undefined ? "Sprite animation" : `Sprite animation "${path}"`;
}

function fileError(path: string | undefined, key: string, expectation: string, actual: unknown): Error {
    return new Error(`${fileLabel(path)}: ${key} must be ${expectation}, got ${describeJson(actual)}`);
}

function isWholeAtLeast(value: unknown, min: number): value is number {
    return typeof value === "number" && Number.isSafeInteger(value) && value >= min;
}

function isPositiveDuration(value: unknown): value is number {
    return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function isNonEmptyString(value: unknown): value is string {
    return typeof value === "string" && value.length > 0;
}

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

function decodedFrames(json: SceneJsonObject, key: string, errorOf: FileErrorOf): number[] {
    const frames = json[FRAMES_KEY];
    const expectation = `a non-empty array of whole numbers >= ${MIN_FRAME_INDEX}`;
    if (!Array.isArray(frames) || frames.length === 0 || !frames.every(frame => isWholeAtLeast(frame, MIN_FRAME_INDEX))) {
        throw errorOf(`${key}.${FRAMES_KEY}`, expectation, frames);
    }
    return frames as number[];
}

function decodedDurations(json: SceneJsonObject, key: string, frameCount: number, errorOf: FileErrorOf): number[] {
    const frameMs = json[FRAME_MS_KEY], durations = json[FRAME_DURATIONS_MS_KEY];
    const hasFrameMs = frameMs !== undefined, hasDurations = durations !== undefined;
    if (hasFrameMs === hasDurations) throw errorOf(key, `a clip with exactly one of "${FRAME_MS_KEY}" or "${FRAME_DURATIONS_MS_KEY}"`, json);
    if (hasFrameMs) {
        if (!isPositiveDuration(frameMs)) throw errorOf(`${key}.${FRAME_MS_KEY}`, "a finite number > 0", frameMs);
        return new Array<number>(frameCount).fill(frameMs);
    }
    const expectation = `an array of ${frameCount} finite numbers > 0, one per frame`;
    if (!Array.isArray(durations) || durations.length !== frameCount || !durations.every(isPositiveDuration)) {
        throw errorOf(`${key}.${FRAME_DURATIONS_MS_KEY}`, expectation, durations);
    }
    return durations as number[];
}

function decodedLoop(json: SceneJsonObject, key: string, errorOf: FileErrorOf): LoopMode {
    const loop = json[LOOP_KEY], members = loopModeSchemaMembers();
    if (typeof loop !== "string" || !Object.hasOwn(members, loop)) {
        throw errorOf(`${key}.${LOOP_KEY}`, `one of ${Object.keys(members).map(name => JSON.stringify(name)).join(", ")}`, loop);
    }
    return members[loop];
}

function decodedFlipX(json: SceneJsonObject, key: string, errorOf: FileErrorOf): boolean {
    const flipX = json[FLIP_X_KEY];
    if (flipX === undefined) return DEFAULT_FLIP_X;
    if (typeof flipX !== "boolean") throw errorOf(`${key}.${FLIP_X_KEY}`, "true or false", flipX);
    return flipX;
}

function decodedClip(json: unknown, index: number, errorOf: FileErrorOf): SpriteAnimationClipSource {
    const key = `${CLIPS_KEY}[${index}]`;
    if (!isSceneJsonObject(json)) throw errorOf(key, "an object", json);
    const name = json[NAME_KEY];
    if (!isNonEmptyString(name)) throw errorOf(`${key}.${NAME_KEY}`, "a non-empty string", name);
    const frames = decodedFrames(json, key, errorOf);
    return {
        name,
        frames,
        frameDurationsMs: decodedDurations(json, key, frames.length, errorOf),
        loop: decodedLoop(json, key, errorOf),
        flipX: decodedFlipX(json, key, errorOf),
    };
}

function decodedClips(json: unknown, errorOf: FileErrorOf): SpriteAnimationClipSource[] {
    if (!Array.isArray(json) || json.length === 0) throw errorOf(CLIPS_KEY, "a non-empty array of clips", json);
    const clips = json.map((clip, index) => decodedClip(clip, index, errorOf));
    const seen = new Set<string>();
    clips.forEach((clip, index) => {
        if (seen.has(clip.name)) throw errorOf(`${CLIPS_KEY}[${index}].${NAME_KEY}`, "a name no earlier clip uses", clip.name);
        seen.add(clip.name);
    });
    return clips;
}

export function isSpriteAnimationFile(path: string): boolean {
    return path.toLowerCase().endsWith(SPRITE_ANIMATION_FILE_SUFFIX);
}

export function migrateSpriteAnimationJson(source: unknown, path?: string): SceneJsonObject {
    let value: unknown;
    try {
        value = typeof source === "string" ? JSON.parse(source) as unknown : source;
    } catch (error) {
        throw new Error(`${fileLabel(path)} is not valid JSON: ${error instanceof Error ? error.message : String(error)}`);
    }
    if (!isSceneJsonObject(value)) throw fileError(path, "the document", "an object", value);
    if (value.format !== SPRITE_ANIMATION_FILE_FORMAT) throw fileError(path, "format", JSON.stringify(SPRITE_ANIMATION_FILE_FORMAT), value.format);
    const version = value.version;
    if (typeof version !== "number" || !Number.isSafeInteger(version)) throw fileError(path, "version", "a whole number", version);
    return migrateDocumentJson(value, version, SPRITE_ANIMATION_FILE_MIGRATIONS, fileLabel(path));
}

export function parseSpriteAnimationFile(source: unknown, path?: string): SpriteAnimationSource {
    const migrated = migrateSpriteAnimationJson(source, path);
    const errorOf: FileErrorOf = (key, expectation, actual) => fileError(path, key, expectation, actual);
    return {source: decodedFramesSource(migrated[SOURCE_KEY], errorOf), clips: decodedClips(migrated[CLIPS_KEY], errorOf)};
}

export function spriteAnimationFileText(document: SceneJsonObject): string {
    return JSON.stringify(document, null, FILE_TEXT_INDENT_SPACES) + FILE_TEXT_END;
}

export function spriteAnimationImagePaths(source: SpriteAnimationSource): string[] {
    const frames = source.source;
    return SHEET_KEY in frames ? [frames.sheet] : [...frames.images];
}
