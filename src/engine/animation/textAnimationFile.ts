import type {DocumentMigrations} from "../scene/documentMigrations";
import type {SceneJsonObject} from "../scene/sceneDocument";
import {
    decodedFrameClips,
    frameAnimationFileErrorOf,
    frameAnimationFileLabel,
    frameAnimationFileText,
    migrateFrameAnimationJson,
} from "./frameClipFile";
import type {FileErrorOf, FrameAnimationFileKind, FrameClipSource} from "./frameClipFile";

export const TEXT_ANIMATION_FILE_FORMAT = "jsengine-text-animation";
export const TEXT_ANIMATION_FILE_VERSION = 1;
export const TEXT_ANIMATION_FILE_SUFFIX = ".textanim.json";
export const TEXT_ANIMATION_FILE_MIGRATIONS: DocumentMigrations = {currentVersion: TEXT_ANIMATION_FILE_VERSION, steps: []};

export type TextAnimationFrameSource = readonly string[];

export type TextAnimationClipSource = FrameClipSource;

export interface TextAnimationSource {
    readonly frames: readonly TextAnimationFrameSource[];
    readonly clips: readonly TextAnimationClipSource[];
}

const TEXT_ANIMATION_FILE_KIND: FrameAnimationFileKind = {
    label: "Text animation",
    format: TEXT_ANIMATION_FILE_FORMAT,
    migrations: TEXT_ANIMATION_FILE_MIGRATIONS,
};

const FRAMES_KEY = "frames";
const CLIPS_KEY = "clips";
const FLIP_X_KEY = "flipX";

function decodedTextFrame(json: unknown, key: string, errorOf: FileErrorOf): TextAnimationFrameSource {
    if (!Array.isArray(json)) throw errorOf(key, "an array of strings, one per row", json);
    json.forEach((row, index) => {
        if (typeof row !== "string") throw errorOf(`${key}[${index}]`, "a string", row);
    });
    return json as string[];
}

function decodedTextFrames(json: unknown, errorOf: FileErrorOf): TextAnimationFrameSource[] {
    if (!Array.isArray(json) || json.length === 0) throw errorOf(FRAMES_KEY, "a non-empty array of frames", json);
    return json.map((frame, index) => decodedTextFrame(frame, `${FRAMES_KEY}[${index}]`, errorOf));
}

function withoutFlipX(clip: FrameClipSource, json: SceneJsonObject, key: string, label: string): TextAnimationClipSource {
    if (json[FLIP_X_KEY] !== undefined) throw new Error(`${label}: ${key}.${FLIP_X_KEY}: ${FLIP_X_KEY} does not apply to text frames`);
    return clip;
}

function checkFrameIndices(clips: readonly TextAnimationClipSource[], frameCount: number, label: string): void {
    for (const clip of clips) {
        const index = clip.frames.find(frame => frame >= frameCount);
        if (index !== undefined) throw new Error(`${label}: clip "${clip.name}" uses frame ${index}, but the file has ${frameCount} frames`);
    }
}

export function isTextAnimationFile(path: string): boolean {
    return path.toLowerCase().endsWith(TEXT_ANIMATION_FILE_SUFFIX);
}

export function migrateTextAnimationJson(source: unknown, path?: string): SceneJsonObject {
    return migrateFrameAnimationJson(TEXT_ANIMATION_FILE_KIND, source, path);
}

export function parseTextAnimationFile(source: unknown, path?: string): TextAnimationSource {
    const migrated = migrateTextAnimationJson(source, path);
    const label = frameAnimationFileLabel(TEXT_ANIMATION_FILE_KIND, path);
    const errorOf = frameAnimationFileErrorOf(TEXT_ANIMATION_FILE_KIND, path);
    const frames = decodedTextFrames(migrated[FRAMES_KEY], errorOf);
    const clips = decodedFrameClips(migrated[CLIPS_KEY], errorOf, (clip, json, key) => withoutFlipX(clip, json, key, label));
    checkFrameIndices(clips, frames.length, label);
    return {frames, clips};
}

export function textAnimationFileText(document: SceneJsonObject): string {
    return frameAnimationFileText(document);
}
