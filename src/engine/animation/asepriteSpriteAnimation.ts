import {dirname, isAbsolutePath, joinPath} from "../platform/paths";
import {describeJson, isSceneJsonObject} from "../scene/sceneDocument";
import type {SceneJsonObject, SceneJsonValue} from "../scene/sceneDocument";
import {isWholeAtLeast} from "./frameClipFile";
import {
    parseSpriteAnimationFile,
    SPRITE_ANIMATION_FILE_FORMAT,
    SPRITE_ANIMATION_FILE_SUFFIX,
    SPRITE_ANIMATION_FILE_VERSION,
} from "./spriteAnimationFile";

export interface AsepriteSpriteAnimationImport {
    readonly document: SceneJsonObject;
    readonly animationPath: string;
    readonly sheetPath: string;
    readonly warnings: readonly string[];
}

interface AsepriteFrame {
    readonly region: SceneJsonObject;
    readonly durationMs: number;
}

interface AsepriteClip {
    readonly name: string;
    readonly frames: readonly number[];
    readonly loop: string;
}

type AsepriteErrorOf = (key: string, expectation: string, actual: unknown) => Error;

const ASEPRITE_APP_NAME = "aseprite";
const JSON_SUFFIX = ".json";
const PARENT_FOLDER = "..";
const PARENT_FOLDER_PREFIX = "../";
const FRAMES_KEY = "frames";
const META_KEY = "meta";
const APP_KEY = "app";
const IMAGE_KEY = "image";
const FRAME_TAGS_KEY = "frameTags";
const FRAME_KEY = "frame";
const ROTATED_KEY = "rotated";
const TRIMMED_KEY = "trimmed";
const SPRITE_SOURCE_SIZE_KEY = "spriteSourceSize";
const SOURCE_SIZE_KEY = "sourceSize";
const DURATION_KEY = "duration";
const NAME_KEY = "name";
const FROM_KEY = "from";
const TO_KEY = "to";
const DIRECTION_KEY = "direction";
const REPEAT_KEY = "repeat";
const X_KEY = "x";
const Y_KEY = "y";
const WIDTH_KEY = "w";
const HEIGHT_KEY = "h";
const FORWARD_DIRECTION = "forward";
const REVERSE_DIRECTION = "reverse";
const PINGPONG_DIRECTION = "pingpong";
const PINGPONG_REVERSE_DIRECTION = "pingpong_reverse";
const LOOP_NAME = "Loop";
const ONCE_NAME = "Once";
const PING_PONG_NAME = "PingPong";
const ENDLESS_REPEAT = 0;
const SINGLE_REPEAT = 1;
const MIN_FRAME_OFFSET = 0;
const MIN_FRAME_EXTENT = 1;
const FIRST_FRAME_INDEX = 0;
const WHOLE_NUMBER_TEXT = /^\d+$/;

function fileName(path: string): string {
    return path.slice(Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\")) + 1);
}

function stemOf(jsonPath: string): string {
    const name = fileName(jsonPath);
    return name.toLowerCase().endsWith(JSON_SUFFIX) ? name.slice(0, name.length - JSON_SUFFIX.length) : name;
}

function asepriteErrorOf(jsonPath: string): AsepriteErrorOf {
    return (key, expectation, actual) => new Error(`Aseprite sheet "${jsonPath}": ${key} must be ${expectation}, got ${describeJson(actual)}`);
}

function asepriteSettingError(jsonPath: string, key: string, problem: string, setting: string): Error {
    return new Error(`Aseprite sheet "${jsonPath}": ${key} ${problem}; export without ${setting}`);
}

function isPositiveDuration(value: unknown): value is number {
    return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function mentionsAseprite(app: unknown): boolean {
    return typeof app === "string" && app.toLowerCase().includes(ASEPRITE_APP_NAME);
}

export function isAsepriteSheetJson(json: unknown): boolean {
    if (!isSceneJsonObject(json)) return false;
    const frames = json[FRAMES_KEY], meta = json[META_KEY];
    const hasFrames = Array.isArray(frames) || isSceneJsonObject(frames);
    return hasFrames && isSceneJsonObject(meta) && typeof meta[IMAGE_KEY] === "string" && mentionsAseprite(meta[APP_KEY]);
}

function frameEntries(frames: SceneJsonValue | undefined, errorOf: AsepriteErrorOf): [key: string, frame: unknown][] {
    const expectation = "a non-empty array or object of frames";
    const entries: [string, unknown][] = Array.isArray(frames)
        ? frames.map((frame, index) => [`${FRAMES_KEY}[${index}]`, frame])
        : isSceneJsonObject(frames) ? Object.keys(frames).map(name => [`${FRAMES_KEY}[${JSON.stringify(name)}]`, frames[name]]) : [];
    if (entries.length === 0) throw errorOf(FRAMES_KEY, expectation, frames);
    return entries;
}

function wholeAtLeast(json: SceneJsonObject, key: string, keyPath: string, min: number, errorOf: AsepriteErrorOf): number {
    const value = json[key];
    if (!isWholeAtLeast(value, min)) throw errorOf(keyPath, `a whole number >= ${min}`, value);
    return value;
}

function isFullSourceSize(spriteSourceSize: SceneJsonValue | undefined, sourceSize: SceneJsonValue | undefined): boolean {
    if (spriteSourceSize === undefined) return true;
    if (!isSceneJsonObject(spriteSourceSize) || !isSceneJsonObject(sourceSize)) return false;
    return spriteSourceSize[X_KEY] === MIN_FRAME_OFFSET && spriteSourceSize[Y_KEY] === MIN_FRAME_OFFSET
        && spriteSourceSize[WIDTH_KEY] === sourceSize[WIDTH_KEY] && spriteSourceSize[HEIGHT_KEY] === sourceSize[HEIGHT_KEY];
}

function decodedFrame(json: unknown, key: string, jsonPath: string, errorOf: AsepriteErrorOf): AsepriteFrame {
    if (!isSceneJsonObject(json)) throw errorOf(key, "an object", json);
    if (json[ROTATED_KEY] === true) throw asepriteSettingError(jsonPath, `${key}.${ROTATED_KEY}`, "is true", "Rotate");
    if (json[TRIMMED_KEY] === true) throw asepriteSettingError(jsonPath, `${key}.${TRIMMED_KEY}`, "is true", "Trim");
    if (!isFullSourceSize(json[SPRITE_SOURCE_SIZE_KEY], json[SOURCE_SIZE_KEY])) {
        throw asepriteSettingError(jsonPath, `${key}.${SPRITE_SOURCE_SIZE_KEY}`, `${describeJson(json[SPRITE_SOURCE_SIZE_KEY])} is not the full ${SOURCE_SIZE_KEY} at 0,0`, "Trim");
    }
    const rectangle = json[FRAME_KEY], rectangleKey = `${key}.${FRAME_KEY}`;
    if (!isSceneJsonObject(rectangle)) throw errorOf(rectangleKey, "an object", rectangle);
    const duration = json[DURATION_KEY];
    if (!isPositiveDuration(duration)) throw errorOf(`${key}.${DURATION_KEY}`, "a finite number > 0", duration);
    return {
        region: {
            x: wholeAtLeast(rectangle, X_KEY, `${rectangleKey}.${X_KEY}`, MIN_FRAME_OFFSET, errorOf),
            y: wholeAtLeast(rectangle, Y_KEY, `${rectangleKey}.${Y_KEY}`, MIN_FRAME_OFFSET, errorOf),
            width: wholeAtLeast(rectangle, WIDTH_KEY, `${rectangleKey}.${WIDTH_KEY}`, MIN_FRAME_EXTENT, errorOf),
            height: wholeAtLeast(rectangle, HEIGHT_KEY, `${rectangleKey}.${HEIGHT_KEY}`, MIN_FRAME_EXTENT, errorOf),
        },
        durationMs: duration,
    };
}

function repeatCount(repeat: SceneJsonValue | undefined, key: string, errorOf: AsepriteErrorOf): number {
    if (repeat === undefined) return ENDLESS_REPEAT;
    if (isWholeAtLeast(repeat, ENDLESS_REPEAT)) return repeat;
    if (typeof repeat === "string" && WHOLE_NUMBER_TEXT.test(repeat)) return Number(repeat);
    throw errorOf(key, `a whole number >= ${ENDLESS_REPEAT}, as a number or a string`, repeat);
}

function isPingPong(direction: string): boolean {
    return direction === PINGPONG_DIRECTION || direction === PINGPONG_REVERSE_DIRECTION;
}

function isReversed(direction: string): boolean {
    return direction === REVERSE_DIRECTION || direction === PINGPONG_REVERSE_DIRECTION;
}

function isKnownDirection(direction: unknown): direction is string {
    return direction === FORWARD_DIRECTION || direction === REVERSE_DIRECTION || direction === PINGPONG_DIRECTION || direction === PINGPONG_REVERSE_DIRECTION;
}

function frameRange(from: number, to: number): number[] {
    return Array.from({length: to - from + 1}, (_, offset) => from + offset);
}

function decodedTag(json: unknown, key: string, frameCount: number, errorOf: AsepriteErrorOf, warnings: string[]): AsepriteClip {
    if (!isSceneJsonObject(json)) throw errorOf(key, "an object", json);
    const name = json[NAME_KEY];
    if (typeof name !== "string" || name.length === 0) throw errorOf(`${key}.${NAME_KEY}`, "a non-empty string", name);
    const lastFrame = frameCount - 1;
    const from = json[FROM_KEY];
    if (!isWholeAtLeast(from, FIRST_FRAME_INDEX) || from > lastFrame) throw errorOf(`${key}.${FROM_KEY}`, `a frame index from ${FIRST_FRAME_INDEX} to ${lastFrame}`, from);
    const to = json[TO_KEY];
    if (!isWholeAtLeast(to, from) || to > lastFrame) throw errorOf(`${key}.${TO_KEY}`, `a frame index from ${from} to ${lastFrame}`, to);
    const direction = json[DIRECTION_KEY];
    if (!isKnownDirection(direction)) {
        const directions = [FORWARD_DIRECTION, REVERSE_DIRECTION, PINGPONG_DIRECTION, PINGPONG_REVERSE_DIRECTION];
        throw errorOf(`${key}.${DIRECTION_KEY}`, `one of ${directions.map(known => JSON.stringify(known)).join(", ")}`, direction);
    }
    const repeat = repeatCount(json[REPEAT_KEY], `${key}.${REPEAT_KEY}`, errorOf);
    const range = frameRange(from, to);
    const frames = isReversed(direction) ? range.reverse() : range;
    const pingPong = isPingPong(direction);
    if (!pingPong && repeat === SINGLE_REPEAT) return {name, frames, loop: ONCE_NAME};
    const loop = pingPong ? PING_PONG_NAME : LOOP_NAME;
    const repeatText = repeat === SINGLE_REPEAT ? "plays once" : `repeats ${repeat} times`;
    if (repeat !== ENDLESS_REPEAT) warnings.push(`tag "${name}" ${repeatText} in Aseprite; imported as ${loop}`);
    return {name, frames, loop};
}

function decodedTags(tags: SceneJsonValue | undefined, frameCount: number, errorOf: AsepriteErrorOf, warnings: string[]): AsepriteClip[] {
    if (tags === undefined) return [];
    if (!Array.isArray(tags)) throw errorOf(`${META_KEY}.${FRAME_TAGS_KEY}`, "an array of tags", tags);
    const seen = new Set<string>();
    return tags.map((tag, index) => {
        const key = `${META_KEY}.${FRAME_TAGS_KEY}[${index}]`;
        const clip = decodedTag(tag, key, frameCount, errorOf, warnings);
        if (seen.has(clip.name)) throw errorOf(`${key}.${NAME_KEY}`, "a name no earlier tag uses", clip.name);
        seen.add(clip.name);
        return clip;
    });
}

function clipDocument(clip: AsepriteClip, frames: readonly AsepriteFrame[]): SceneJsonObject {
    const durations = clip.frames.map(index => frames[index].durationMs);
    const timing: SceneJsonObject = durations.every(duration => duration === durations[0]) ? {frameMs: durations[0]} : {frameDurationsMs: durations};
    return {name: clip.name, frames: [...clip.frames], ...timing, loop: clip.loop};
}

function decodedSheetPath(meta: SceneJsonObject, jsonPath: string, errorOf: AsepriteErrorOf): string {
    const image = meta[IMAGE_KEY], key = `${META_KEY}.${IMAGE_KEY}`;
    if (typeof image !== "string" || image.length === 0 || isAbsolutePath(image)) throw errorOf(key, "a non-empty path relative to the json's folder", image);
    const sheetPath = joinPath(dirname(jsonPath), image);
    if (sheetPath === PARENT_FOLDER || sheetPath.startsWith(PARENT_FOLDER_PREFIX)) throw errorOf(key, "a path inside the project", image);
    return sheetPath;
}

function parsedJson(text: string, jsonPath: string): unknown {
    try {
        return JSON.parse(text) as unknown;
    } catch (error) {
        throw new Error(`Aseprite sheet "${jsonPath}" is not valid JSON: ${error instanceof Error ? error.message : String(error)}`);
    }
}

export function importAsepriteSpriteAnimation(text: string, jsonPath: string): AsepriteSpriteAnimationImport {
    const errorOf = asepriteErrorOf(jsonPath);
    const json = parsedJson(text, jsonPath);
    if (!isSceneJsonObject(json)) throw errorOf("the document", "an object", json);
    const meta = json[META_KEY];
    if (!isSceneJsonObject(meta)) throw errorOf(META_KEY, "an object", meta);
    if (!mentionsAseprite(meta[APP_KEY])) throw errorOf(`${META_KEY}.${APP_KEY}`, `a string mentioning "${ASEPRITE_APP_NAME}"`, meta[APP_KEY]);
    const sheetPath = decodedSheetPath(meta, jsonPath, errorOf);
    const frames = frameEntries(json[FRAMES_KEY], errorOf).map(([key, frame]) => decodedFrame(frame, key, jsonPath, errorOf));
    const warnings: string[] = [];
    const tagged = decodedTags(meta[FRAME_TAGS_KEY], frames.length, errorOf, warnings);
    const stem = stemOf(jsonPath);
    const clips = tagged.length > 0 ? tagged : [{name: stem, frames: frameRange(FIRST_FRAME_INDEX, frames.length - 1), loop: LOOP_NAME}];
    const animationPath = joinPath(dirname(jsonPath), stem + SPRITE_ANIMATION_FILE_SUFFIX);
    const document: SceneJsonObject = {
        format: SPRITE_ANIMATION_FILE_FORMAT,
        version: SPRITE_ANIMATION_FILE_VERSION,
        source: {sheet: sheetPath, regions: frames.map(frame => frame.region)},
        clips: clips.map(clip => clipDocument(clip, frames)),
    };
    parseSpriteAnimationFile(document, animationPath);
    return {document, animationPath, sheetPath, warnings};
}
