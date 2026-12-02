import {migrateDocumentJson} from "../scene/documentMigrations";
import type {DocumentMigrations} from "../scene/documentMigrations";
import {describeJson, isSceneJsonObject} from "../scene/sceneDocument";
import type {SceneJsonObject} from "../scene/sceneDocument";
import type {LoopMode} from "./loopMode";
import {loopModeSchemaMembers} from "./loopModeSchema";

export interface FrameClipSource {
    readonly name: string;
    readonly frames: readonly number[];
    readonly frameDurationsMs: readonly number[];
    readonly loop: LoopMode;
}

export interface FrameAnimationFileKind {
    readonly label: string;
    readonly format: string;
    readonly migrations: DocumentMigrations;
}

export type FileErrorOf = (key: string, expectation: string, actual: unknown) => Error;

export type ClipExtension<Clip> = (clip: FrameClipSource, json: SceneJsonObject, key: string) => Clip;

const CLIPS_KEY = "clips";
const NAME_KEY = "name";
const FRAMES_KEY = "frames";
const FRAME_MS_KEY = "frameMs";
const FRAME_DURATIONS_MS_KEY = "frameDurationsMs";
const LOOP_KEY = "loop";
const MIN_FRAME_INDEX = 0;
const FILE_TEXT_INDENT_SPACES = 2;
const FILE_TEXT_END = "\n";

export function frameAnimationFileLabel(kind: FrameAnimationFileKind, path: string | undefined): string {
    return path === undefined ? kind.label : `${kind.label} "${path}"`;
}

export function frameAnimationFileErrorOf(kind: FrameAnimationFileKind, path: string | undefined): FileErrorOf {
    return (key, expectation, actual) => new Error(`${frameAnimationFileLabel(kind, path)}: ${key} must be ${expectation}, got ${describeJson(actual)}`);
}

export function isWholeAtLeast(value: unknown, min: number): value is number {
    return typeof value === "number" && Number.isSafeInteger(value) && value >= min;
}

function isPositiveDuration(value: unknown): value is number {
    return typeof value === "number" && Number.isFinite(value) && value > 0;
}

export function isNonEmptyString(value: unknown): value is string {
    return typeof value === "string" && value.length > 0;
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

function decodedClip<Clip>(json: unknown, index: number, errorOf: FileErrorOf, extended: ClipExtension<Clip>): Clip {
    const key = `${CLIPS_KEY}[${index}]`;
    if (!isSceneJsonObject(json)) throw errorOf(key, "an object", json);
    const name = json[NAME_KEY];
    if (!isNonEmptyString(name)) throw errorOf(`${key}.${NAME_KEY}`, "a non-empty string", name);
    const frames = decodedFrames(json, key, errorOf);
    const clip: FrameClipSource = {
        name,
        frames,
        frameDurationsMs: decodedDurations(json, key, frames.length, errorOf),
        loop: decodedLoop(json, key, errorOf),
    };
    return extended(clip, json, key);
}

export function decodedFrameClips<Clip extends FrameClipSource>(json: unknown, errorOf: FileErrorOf, extended: ClipExtension<Clip>): Clip[] {
    if (!Array.isArray(json) || json.length === 0) throw errorOf(CLIPS_KEY, "a non-empty array of clips", json);
    const clips = json.map((clip, index) => decodedClip(clip, index, errorOf, extended));
    const seen = new Set<string>();
    clips.forEach((clip, index) => {
        if (seen.has(clip.name)) throw errorOf(`${CLIPS_KEY}[${index}].${NAME_KEY}`, "a name no earlier clip uses", clip.name);
        seen.add(clip.name);
    });
    return clips;
}

export function migrateFrameAnimationJson(kind: FrameAnimationFileKind, source: unknown, path: string | undefined): SceneJsonObject {
    const label = frameAnimationFileLabel(kind, path);
    let value: unknown;
    try {
        value = typeof source === "string" ? JSON.parse(source) as unknown : source;
    } catch (error) {
        throw new Error(`${label} is not valid JSON: ${error instanceof Error ? error.message : String(error)}`);
    }
    const errorOf = frameAnimationFileErrorOf(kind, path);
    if (!isSceneJsonObject(value)) throw errorOf("the document", "an object", value);
    if (value.format !== kind.format) throw errorOf("format", JSON.stringify(kind.format), value.format);
    const version = value.version;
    if (typeof version !== "number" || !Number.isSafeInteger(version)) throw errorOf("version", "a whole number", version);
    return migrateDocumentJson(value, version, kind.migrations, label);
}

export function frameAnimationFileText(document: SceneJsonObject): string {
    return JSON.stringify(document, null, FILE_TEXT_INDENT_SPACES) + FILE_TEXT_END;
}
