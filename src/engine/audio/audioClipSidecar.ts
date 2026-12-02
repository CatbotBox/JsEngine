import type {FileSource} from "../platform/platform";
import {migrateDocumentJson} from "../scene/documentMigrations";
import type {DocumentMigrations} from "../scene/documentMigrations";
import {describeJson, isSceneJsonObject} from "../scene/sceneDocument";
import type {SceneJsonObject} from "../scene/sceneDocument";

export const AUDIO_CLIP_SIDECAR_FORMAT = "jsengine-audio-clip";
export const AUDIO_CLIP_SIDECAR_VERSION = 1;
export const AUDIO_CLIP_SIDECAR_SUFFIX = ".clip.json";
export const AUDIO_CLIP_SIDECAR_MIGRATIONS: DocumentMigrations = {currentVersion: AUDIO_CLIP_SIDECAR_VERSION, steps: []};

export const AUDIO_CLIP_PRELOADS_WITHOUT_SIDECAR = true;

const PRELOAD_KEY = "preload";
const FILE_TEXT_INDENT_SPACES = 2;
const FILE_TEXT_END = "\n";

export interface AudioClipSidecar {
    readonly preload: boolean;
}

export function isAudioClipSidecarFile(path: string): boolean {
    return path.toLowerCase().endsWith(AUDIO_CLIP_SIDECAR_SUFFIX);
}

export function audioClipSidecarPathOf(clipPath: string): string {
    return clipPath + AUDIO_CLIP_SIDECAR_SUFFIX;
}

function sidecarLabel(path: string | undefined): string {
    return path === undefined ? "Audio clip settings" : `Audio clip settings "${path}"`;
}

function sidecarError(path: string | undefined, key: string, expectation: string, actual: unknown): Error {
    return new Error(`${sidecarLabel(path)}: ${key} must be ${expectation}, got ${describeJson(actual)}`);
}

export function migrateAudioClipSidecarJson(source: unknown, path?: string): SceneJsonObject {
    let value: unknown;
    try {
        value = typeof source === "string" ? JSON.parse(source) as unknown : source;
    } catch (error) {
        throw new Error(`${sidecarLabel(path)} is not valid JSON: ${error instanceof Error ? error.message : String(error)}`);
    }
    if (!isSceneJsonObject(value)) throw sidecarError(path, "the document", "an object", value);
    if (value.format !== AUDIO_CLIP_SIDECAR_FORMAT) throw sidecarError(path, "format", JSON.stringify(AUDIO_CLIP_SIDECAR_FORMAT), value.format);
    const version = value.version;
    if (typeof version !== "number" || !Number.isSafeInteger(version)) throw sidecarError(path, "version", "a whole number", version);
    return migrateDocumentJson(value, version, AUDIO_CLIP_SIDECAR_MIGRATIONS, sidecarLabel(path));
}

export function parseAudioClipSidecar(source: unknown, path?: string): AudioClipSidecar {
    const migrated = migrateAudioClipSidecarJson(source, path);
    const preload = migrated[PRELOAD_KEY];
    if (typeof preload !== "boolean") throw sidecarError(path, PRELOAD_KEY, "true or false", preload);
    return {preload};
}

export function audioClipSidecarText(document: SceneJsonObject): string {
    return JSON.stringify(document, null, FILE_TEXT_INDENT_SPACES) + FILE_TEXT_END;
}

export function serializeAudioClipSidecar(sidecar: AudioClipSidecar): string {
    return audioClipSidecarText({format: AUDIO_CLIP_SIDECAR_FORMAT, version: AUDIO_CLIP_SIDECAR_VERSION, [PRELOAD_KEY]: sidecar.preload});
}

export function audioClipPreloadsByDefault(clipPath: string, files: FileSource): boolean {
    const sidecar = audioClipSidecarPathOf(clipPath);
    return files.exists(sidecar) ? parseAudioClipSidecar(files.readText(sidecar), sidecar).preload : AUDIO_CLIP_PRELOADS_WITHOUT_SIDECAR;
}
