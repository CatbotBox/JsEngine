import type {ProjectEntry} from "../project/projectFileSystem";
import {PROJECT_FILE_KIND_TITLES, projectFileKind} from "./projectFiles";

export type FileFact = readonly [label: string, value: string];

const BYTES_PER_KILOBYTE = 1024;
const SIZE_UNITS: readonly string[] = ["KB", "MB", "GB"];
const SIZE_DECIMALS = 1;
const UNKNOWN_MTIME_MS = 0;
const UNKNOWN_TEXT = "unknown";

export function formatFileSize(bytes: number): string {
    if (bytes < BYTES_PER_KILOBYTE) return `${bytes} B`;
    let value = bytes / BYTES_PER_KILOBYTE;
    let unit = 0;
    while (value >= BYTES_PER_KILOBYTE && unit < SIZE_UNITS.length - 1) {
        value /= BYTES_PER_KILOBYTE;
        unit++;
    }
    return `${value.toFixed(SIZE_DECIMALS)} ${SIZE_UNITS[unit]}`;
}

export function fileFactsOf(entry: ProjectEntry): FileFact[] {
    return [
        ["Kind", PROJECT_FILE_KIND_TITLES[projectFileKind(entry.path)]],
        ["Size", formatFileSize(entry.size)],
        ["Modified", entry.mtimeMs === UNKNOWN_MTIME_MS ? UNKNOWN_TEXT : new Date(entry.mtimeMs).toLocaleString()],
    ];
}
