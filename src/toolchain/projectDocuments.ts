import {join, relative} from "path";
import {DISK_FILE_SYSTEM} from "./files/diskFileSystem";
import type {ToolchainFileSystem} from "./files/toolchainFileSystem";
import {hasProjectManifest} from "./project";
import {isProjectDocument, isSceneOrPrefab} from "./projectDocumentNames";
import {GENERATED_FOLDER} from "./projectLayout";
import {slashed} from "./repoPaths";
import {compareText} from "./textOrder";

export {isProjectDocument, isSceneOrPrefab};

const SKIPPED_FOLDERS: ReadonlySet<string> = new Set([".jsengine", "node_modules", GENERATED_FOLDER]);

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
