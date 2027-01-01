import {join, relative} from "path";
import {SCENE_FILE_SUFFIX} from "../engine/project/projectManifest";
import {DATA_ASSET_FILE_SUFFIX, PREFAB_FILE_SUFFIX} from "../engine/scene";
import {DISK_FILE_SYSTEM} from "./files/diskFileSystem";
import type {ToolchainFileSystem} from "./files/toolchainFileSystem";
import {compareText} from "./generate/projectSources";
import {hasProjectManifest} from "./project";
import {GENERATED_FOLDER} from "./projectLayout";
import {slashed} from "./repoPaths";

const SKIPPED_FOLDERS: ReadonlySet<string> = new Set([".jsengine", "node_modules", GENERATED_FOLDER]);

export function isSceneOrPrefab(path: string): boolean {
    const lower = path.toLowerCase();
    return lower.endsWith(SCENE_FILE_SUFFIX) || lower.endsWith(PREFAB_FILE_SUFFIX);
}

export function isProjectDocument(path: string): boolean {
    return isSceneOrPrefab(path) || path.toLowerCase().endsWith(DATA_ASSET_FILE_SUFFIX);
}

export function documentPathsUnder(folder: string, matches: (path: string) => boolean = isProjectDocument, fileSystem: ToolchainFileSystem = DISK_FILE_SYSTEM): string[] {
    return documentPathsIn(folder, folder, matches, fileSystem);
}

function documentPathsIn(directory: string, folder: string, matches: (path: string) => boolean, fileSystem: ToolchainFileSystem): string[] {
    return fileSystem.entriesOf(directory).flatMap(entry => {
        const path = join(directory, entry.name);
        if (entry.isDirectory()) return SKIPPED_FOLDERS.has(entry.name) || hasProjectManifest(path, fileSystem) ? [] : documentPathsIn(path, folder, matches, fileSystem);
        return matches(entry.name) ? [slashed(relative(folder, path))] : [];
    }).sort(compareText);
}
