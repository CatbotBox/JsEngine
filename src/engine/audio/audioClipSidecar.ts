import type {FileSource} from "../platform/platform";
import {documentError, documentFileText, documentLabel, versionedDocumentJson} from "../scene/sceneDocument";

export const AUDIO_CLIP_SIDECAR_FORMAT = "jsengine-audio-clip";
export const AUDIO_CLIP_SIDECAR_VERSION = 1;
export const AUDIO_CLIP_SIDECAR_SUFFIX = ".clip.json";

export const AUDIO_CLIP_PRELOADS_WITHOUT_SIDECAR = true;

const PRELOAD_KEY = "preload";
const DOCUMENT_KIND = "Audio clip settings";

export interface AudioClipSidecar {
    readonly preload: boolean;
}

export function isAudioClipSidecarFile(path: string): boolean {
    return path.toLowerCase().endsWith(AUDIO_CLIP_SIDECAR_SUFFIX);
}

export function audioClipSidecarPathOf(clipPath: string): string {
    return clipPath + AUDIO_CLIP_SIDECAR_SUFFIX;
}

export function parseAudioClipSidecar(source: unknown, path?: string): AudioClipSidecar {
    const label = documentLabel(DOCUMENT_KIND, path);
    const json = versionedDocumentJson(source, label, AUDIO_CLIP_SIDECAR_FORMAT, AUDIO_CLIP_SIDECAR_VERSION);
    const preload = json[PRELOAD_KEY];
    if (typeof preload !== "boolean") throw documentError(label, PRELOAD_KEY, "true or false", preload);
    return {preload};
}

export function serializeAudioClipSidecar(sidecar: AudioClipSidecar): string {
    return documentFileText({format: AUDIO_CLIP_SIDECAR_FORMAT, version: AUDIO_CLIP_SIDECAR_VERSION, [PRELOAD_KEY]: sidecar.preload});
}

export function audioClipPreloadsByDefault(clipPath: string, files: FileSource): boolean {
    const sidecar = audioClipSidecarPathOf(clipPath);
    return files.exists(sidecar) ? parseAudioClipSidecar(files.readText(sidecar), sidecar).preload : AUDIO_CLIP_PRELOADS_WITHOUT_SIDECAR;
}
