import {AUDIO_CLIP_SIDECAR_SUFFIX} from "../../engine/audio/audioClipSidecar";
import {SPRITE_IMAGE_SIDECAR_SUFFIX} from "../../engine/rendering/2d/spriteImageSidecar";
import {topmostPaths} from "./fileUndo";
import type {FileMove} from "../project/projectFileMoves";
import {projectFileKind} from "./projectFiles";
import type {ProjectFileKind} from "./projectFiles";

const SETTINGS_SUFFIXES: Partial<Readonly<Record<ProjectFileKind, string>>> = {image: SPRITE_IMAGE_SIDECAR_SUFFIX, audio: AUDIO_CLIP_SIDECAR_SUFFIX};

export interface PathWithSettings {
    readonly path: string;
    readonly settingsPath?: string;
}

function settingsPathOf(assetPath: string): string | undefined {
    const suffix = SETTINGS_SUFFIXES[projectFileKind(assetPath)];
    return suffix === undefined ? undefined : assetPath + suffix;
}

function assetPathOf(settingsPath: string): string | undefined {
    return Object.values(SETTINGS_SUFFIXES).map(suffix => settingsPath.slice(0, -suffix.length)).find(assetPath => settingsPathOf(assetPath) === settingsPath);
}

export function withSettingsFiles(paths: readonly string[], existing: ReadonlySet<string>): PathWithSettings[] {
    const topmost = topmostPaths(paths), chosen = new Set(topmost);
    const alone = topmost.filter(path => {
        const assetPath = assetPathOf(path);
        return assetPath === undefined || !chosen.has(assetPath);
    });
    return alone.map(path => {
        const settingsPath = settingsPathOf(path);
        return settingsPath !== undefined && existing.has(settingsPath) ? {path, settingsPath} : {path};
    });
}

export function filePathsOf({path, settingsPath}: PathWithSettings): string[] {
    return settingsPath === undefined ? [path] : [path, settingsPath];
}

export function movesTo(target: string, moved: PathWithSettings): FileMove[] {
    return filePathsOf(moved).map(from => ({from, to: target + from.slice(moved.path.length)}));
}

export function withAssetsOfSettings(paths: ReadonlySet<string>): Set<string> {
    const assets = [...paths].map(assetPathOf).filter(assetPath => assetPath !== undefined);
    return new Set([...paths, ...assets]);
}
