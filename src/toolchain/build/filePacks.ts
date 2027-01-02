import {extname, posix} from "path";
import type {AssetManifestFile, PackedFile} from "../../hosts/web/projectAssetManifest";
import {BYTES_PER_KB} from "../../engine/math/units";
import {fileVersionOf} from "../fileVersion";

export const PACKS_FOLDER = "jsengine.packs";
export const MOST_PACKED_FILE_BYTES = 32 * BYTES_PER_KB;
export const MOST_PACK_BYTES_MEANT = 96 * BYTES_PER_KB;

const SETTINGS_EXTENSION = ".json";
const PACK_EXTENSION = ".pack";
const FEWEST_FILES_IN_PACK = 2;
const HASH_DIGITS_USED = 8;
const HEX = 16;
const OWN_FOLDER = "";

const PackKind = {Settings: "settings", Contents: "contents"} as const;

export interface PackableFile {
    readonly path: string;
    readonly bytes: Uint8Array;
    readonly startOf?: string;
}

export interface FilePack {
    readonly path: string;
    readonly startOf?: string;
    readonly bytes: Uint8Array;
    readonly files: readonly PackedFile[];
}

export function isPackable({path, size, statOnly, lazy, startOf, gzipParts}: AssetManifestFile, splashFiles: ReadonlySet<string>): boolean {
    const isNeededAtStart = lazy !== true || startOf !== undefined;
    return statOnly !== true && isNeededAtStart && gzipParts === undefined && size <= MOST_PACKED_FILE_BYTES && !splashFiles.has(path);
}

function packsFor(totalBytes: number): number {
    let packs = 1;
    while (totalBytes / packs > MOST_PACK_BYTES_MEANT) packs *= 2;
    return packs;
}

function groupedBy<Item>(items: readonly Item[], keyOf: (item: Item) => string): Map<string, Item[]> {
    const groups = new Map<string, Item[]>();
    for (const item of items) groups.set(keyOf(item), [...groups.get(keyOf(item)) ?? [], item]);
    return groups;
}

function placeOf(path: string, packs: number): number {
    return parseInt(fileVersionOf(Buffer.from(path)).slice(0, HASH_DIGITS_USED), HEX) % packs;
}

function packed(path: string, files: readonly PackableFile[]): FilePack {
    let offset = 0;
    const places = files.map(({path: file, bytes}) => {
        const place = {path: file, size: bytes.length, offset};
        offset += bytes.length;
        return place;
    });
    return {path, bytes: Buffer.concat(files.map(({bytes}) => bytes)), files: places};
}

export function packsOf(files: readonly PackableFile[]): FilePack[] {
    const sorted = [...files].sort((a, b) => a.path < b.path ? -1 : 1), kindOf = ({path}: PackableFile): string => extname(path).toLowerCase() === SETTINGS_EXTENSION ? PackKind.Settings : PackKind.Contents;
    return [...groupedBy(sorted, ({startOf = OWN_FOLDER}) => startOf)].flatMap(([folder, started]) => [...groupedBy(started, kindOf)].flatMap(([kind, sameKind]) => {
        const packs = packsFor(sameKind.reduce((sum, {bytes}) => sum + bytes.length, 0));
        return [...groupedBy(sameKind, ({path}) => String(placeOf(path, packs)))].sort(([a], [b]) => Number(a) - Number(b))
            .filter(([, members]) => members.length >= FEWEST_FILES_IN_PACK)
            .map(([place, members]) => ({...packed(posix.join(folder, PACKS_FOLDER, `${kind}${place}of${packs}${PACK_EXTENSION}`), members), ...folder === OWN_FOLDER ? {} : {startOf: folder}}));
    }));
}
