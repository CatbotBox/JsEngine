import type {ProjectAssetManifest} from "../../hosts/web/projectAssetManifest";
import type {ProjectAssetSources} from "../build/projectAssetRecorder";
import {ENGINE_IMPORT_PREFIX, GENERATED_FOLDER, GENERATED_SCHEMAS_EXPORT} from "../projectLayout";

export interface ListedProjectFile {
    readonly path: string;
    readonly bytes: Uint8Array<ArrayBuffer>;
    readonly mtimeMs: number;
}

export interface AssetListingRequest {
    readonly files: readonly ListedProjectFile[];
    readonly sources: ProjectAssetSources;
}

export interface AssetListing {
    readonly manifest: ProjectAssetManifest;
    readonly writtenFiles: readonly ListedProjectFile[];
}

export type AssetListingAnswer = {readonly listing: AssetListing} | {readonly error: string};

export const ASSET_LISTING_ENTRY_POINT = "toolchain/assetListing";
export const ASSET_LISTING_MAIN_FILE = `${GENERATED_FOLDER}/main.asset-listing.ts`;
export const ASSET_LISTING_MAIN = [
    `import {${GENERATED_SCHEMAS_EXPORT}} from "./schemas";`,
    `import {answerAssetListings} from "${ENGINE_IMPORT_PREFIX}${ASSET_LISTING_ENTRY_POINT}";`,
    "",
    `answerAssetListings(${GENERATED_SCHEMAS_EXPORT});`,
    "",
].join("\n");

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
    return typeof value === "object" && value !== null;
}

function isStringList(value: unknown): value is readonly string[] {
    return Array.isArray(value) && value.every(item => typeof item === "string");
}

function isOptionalFlag(value: unknown): boolean {
    return value === undefined || typeof value === "boolean";
}

function isManifestFile(value: unknown): boolean {
    return isRecord(value) && typeof value.path === "string" && typeof value.size === "number" && typeof value.mtimeMs === "number" && isOptionalFlag(value.lazy) && isOptionalFlag(value.statOnly);
}

function isManifestPrefab(value: unknown): boolean {
    return isRecord(value) && typeof value.name === "string" && typeof value.path === "string" && isStringList(value.meshes) && isStringList(value.files);
}

function isManifest(value: unknown): value is ProjectAssetManifest {
    return isRecord(value) && Array.isArray(value.files) && value.files.every(isManifestFile) && Array.isArray(value.prefabs) && value.prefabs.every(isManifestPrefab)
        && (value.splashFiles === undefined || isStringList(value.splashFiles));
}

function isListedFile(value: unknown): value is ListedProjectFile {
    return isRecord(value) && typeof value.path === "string" && value.bytes instanceof Uint8Array && typeof value.mtimeMs === "number";
}

export function isAssetListingAnswer(value: unknown): value is AssetListingAnswer {
    if (!isRecord(value)) return false;
    if (typeof value.error === "string") return true;
    return isRecord(value.listing) && isManifest(value.listing.manifest) && Array.isArray(value.listing.writtenFiles) && value.listing.writtenFiles.every(isListedFile);
}
