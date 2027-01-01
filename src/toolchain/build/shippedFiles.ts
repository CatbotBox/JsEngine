import {extname, join} from "path";
import {BYTES_PER_KB, BYTES_PER_MB} from "../../engine/math/units";
import {DISK_FILE_SYSTEM} from "../files/diskFileSystem";
import type {ToolchainFileSystem} from "../files/toolchainFileSystem";
import {hasProjectManifest} from "../project";
import {isWebProjectDataFile} from "./webDistFiles";

const PROJECT_FOLDERS_LEFT_OUT: ReadonlySet<string> = new Set([".jsengine", "node_modules"]);
const MIN_GZIP_SAVING_FRACTION = 0.1;
const MIN_GZIP_BYTES = 64 * BYTES_PER_KB;
const GZIP_PART_BYTES = 20 * BYTES_PER_MB;
const JSON_EXTENSION = ".json";
const PRECOMPRESSED_EXTENSIONS: ReadonlySet<string> = new Set([".png", ".jpg", ".jpeg", ".gif", ".webp", ".gz", ".zip", ".mp3", ".ogg", ".opus"]);

export function projectDataFilesUnder(directory: string, fileSystem: ToolchainFileSystem = DISK_FILE_SYSTEM): string[] {
    return fileSystem.entriesOf(directory).flatMap(entry => {
        const path = join(directory, entry.name);
        if (entry.isDirectory()) return PROJECT_FOLDERS_LEFT_OUT.has(entry.name) || hasProjectManifest(path, fileSystem) ? [] : projectDataFilesUnder(path, fileSystem);
        return isWebProjectDataFile(entry.name) ? [path] : [];
    });
}

export function isWorthCompressing(path: string, sizeBytes: number): boolean {
    return sizeBytes >= MIN_GZIP_BYTES && !PRECOMPRESSED_EXTENSIONS.has(extname(path).toLowerCase());
}

export function compactedAsset(path: string, bytes: Uint8Array<ArrayBuffer>): Uint8Array<ArrayBuffer> {
    return extname(path).toLowerCase() === JSON_EXTENSION ? new TextEncoder().encode(JSON.stringify(JSON.parse(new TextDecoder().decode(bytes)))) : bytes;
}

export function gzipPartsIfWorthIt(compressed: Uint8Array, sizeBytes: number): readonly Uint8Array[] | undefined {
    if (compressed.length > sizeBytes * (1 - MIN_GZIP_SAVING_FRACTION)) return undefined;
    return Array.from({length: Math.ceil(compressed.length / GZIP_PART_BYTES)}, (_, part) => compressed.subarray(part * GZIP_PART_BYTES, (part + 1) * GZIP_PART_BYTES));
}
