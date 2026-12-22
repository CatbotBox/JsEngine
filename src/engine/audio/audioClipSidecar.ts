import type {FileSource} from "../platform/platform";
import {describeJson, versionedDocumentJson} from "../scene/sceneDocument";

export const AUDIO_CLIP_SIDECAR_FORMAT = "jsengine-audio-clip";
export const AUDIO_CLIP_SIDECAR_VERSION = 1;
export const AUDIO_CLIP_SIDECAR_SUFFIX = ".clip.json";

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

export function parseAudioClipSidecar(source: unknown, path?: string): AudioClipSidecar {
    const json = versionedDocumentJson(source, sidecarLabel(path), AUDIO_CLIP_SIDECAR_FORMAT, AUDIO_CLIP_SIDECAR_VERSION);
    const preload = json[PRELOAD_KEY];
    if (typeof preload !== "boolean") throw sidecarError(path, PRELOAD_KEY, "true or false", preload);
    return {preload};
}

export function serializeAudioClipSidecar(sidecar: AudioClipSidecar): string {
    return JSON.stringify({format: AUDIO_CLIP_SIDECAR_FORMAT, version: AUDIO_CLIP_SIDECAR_VERSION, [PRELOAD_KEY]: sidecar.preload}, null, FILE_TEXT_INDENT_SPACES) + FILE_TEXT_END;
}

export function audioClipPreloadsByDefault(clipPath: string, files: FileSource): boolean {
    const sidecar = audioClipSidecarPathOf(clipPath);
    return files.exists(sidecar) ? parseAudioClipSidecar(files.readText(sidecar), sidecar).preload : AUDIO_CLIP_PRELOADS_WITHOUT_SIDECAR;
}
