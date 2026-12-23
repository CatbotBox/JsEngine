import {AUDIO_CLIP_PRELOADS_WITHOUT_SIDECAR, audioClipSidecarPathOf, parseAudioClipSidecar, serializeAudioClipSidecar} from "../../engine/audio/audioClipSidecar";
import {writeFileForUndo} from "./fileUndo";
import type {ProjectFileOperations} from "./fileUndo";
import {baseNameOf, normalizeProjectPath} from "./projectFiles";
import type {UndoCommand} from "./undoStack";

export function clipPreloadLabel(clipPath: string, preload: boolean): string {
    return `${preload ? "Preload" : "Load on Demand"} ${baseNameOf(clipPath)}`;
}

export async function settingsFilePreloads(files: Pick<ProjectFileOperations, "list" | "read">, settingsPath: string): Promise<boolean> {
    const exists = (await files.list()).some(entry => entry.kind === "file" && normalizeProjectPath(entry.path) === settingsPath);
    if (!exists) return AUDIO_CLIP_PRELOADS_WITHOUT_SIDECAR;
    return parseAudioClipSidecar(new TextDecoder().decode(await files.read(settingsPath)), settingsPath).preload;
}

export function clipPreloads(files: Pick<ProjectFileOperations, "list" | "read">, clipPath: string): Promise<boolean> {
    return settingsFilePreloads(files, normalizeProjectPath(audioClipSidecarPathOf(normalizeProjectPath(clipPath))));
}

export function writeClipPreload(files: ProjectFileOperations, clipPath: string, preload: boolean): Promise<UndoCommand> {
    return writeFileForUndo(files, clipPreloadLabel(clipPath, preload), audioClipSidecarPathOf(normalizeProjectPath(clipPath)), serializeAudioClipSidecar({preload}));
}
