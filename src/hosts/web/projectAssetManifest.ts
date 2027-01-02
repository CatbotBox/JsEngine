import {joinPath} from "../../engine/platform/paths";
import {NO_FILE_VERSIONS} from "./fileVersions";
import type {FileVersions} from "./fileVersions";
import type {PreloadEntry, PreloadedFileSource} from "./preloadedFileSource";

export const PROJECT_ASSET_MANIFEST_FILE = "jsengine.assets.json";

export interface AssetManifestFile extends PreloadEntry {
    readonly size: number;
    readonly mtimeMs: number;
    readonly startOf?: string;
}

export interface PackedFile {
    readonly path: string;
    readonly size: number;
    readonly offset: number;
}

export interface AssetManifestPack extends PreloadEntry {
    readonly size: number;
    readonly files: readonly PackedFile[];
}

export interface AssetManifestPrefab {
    readonly name: string;
    readonly path: string;
    readonly meshes: readonly string[];
    readonly files: readonly string[];
}

export interface ProjectAssetManifest {
    readonly prefabs: readonly AssetManifestPrefab[];
    readonly files: readonly AssetManifestFile[];
    readonly packs?: readonly AssetManifestPack[];
    readonly splashFiles?: readonly string[];
    readonly versions?: FileVersions;
}

export function projectAssetManifestPath(directory: string): string {
    return joinPath(directory, PROJECT_ASSET_MANIFEST_FILE);
}

export async function fetchProjectAssetManifest(files: PreloadedFileSource, directory: string, versionOrNone?: string): Promise<ProjectAssetManifest> {
    const path = projectAssetManifestPath(directory);
    await files.refetch([path], versionOrNone === undefined ? NO_FILE_VERSIONS : {[path]: versionOrNone});
    if (!files.exists(path)) throw new Error(`${path} was not found: build the site with jsengine build --target web, which lists the project's asset files there`);
    return JSON.parse(files.readText(path)) as ProjectAssetManifest;
}
