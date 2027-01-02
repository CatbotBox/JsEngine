import {PROJECT_MANIFEST_FILE} from "../../engine/project/projectManifest";
import {holdsUnshowableCharacters, oneLineText} from "../../engine/project/oneLineText";
import {GENERATED_FOLDER, projectRelativePath} from "../../engine/project/projectPaths";
import {UNIX_REGULAR_FILE, ZipWriter} from "./zipArchive";
import {zipListing, ZipProblem} from "./zipReading";
import type {ZipLimits, ZipListing} from "./zipReading";

export interface ZippedFile {
    readonly path: string;
    readonly bytes: Uint8Array<ArrayBuffer>;
    readonly modifiedMs: number;
}

const MEGABYTE = 1_000_000;
const SEPARATOR = "/";
const PROJECT_ROOT = "";
const READABLE_FILE = UNIX_REGULAR_FILE | 0o644;
const DEFLATE_RAW: CompressionFormat = "deflate-raw";
const FOLDERS_LEFT_OUT: ReadonlySet<string> = new Set([".git", "git~1", ".jsengine", "node_modules", "__macosx"]);
const FILES_LEFT_OUT: ReadonlySet<string> = new Set([".ds_store", "thumbs.db", "desktop.ini"]);
const CHARACTERS_SOME_COMPUTERS_SKIP = /[\u200C-\u200F\u202A-\u202E\u206A-\u206F\uFEFF]/gu;
const ENDINGS_SOME_COMPUTERS_DROP = /(?::.*|[. ]+)$/su;
const MAX_PATH_CHARACTERS = 1024;
const MAX_NAME_CHARACTERS = 255;
const MAX_SHOWN_PATH_CHARACTERS = 120;

export const PROJECT_ZIP_ENDING = ".zip";
export const PROJECT_ZIP_LIMITS: ZipLimits = {maxEntries: 10_000, maxUnpackedBytes: 500 * MEGABYTE, maxFileBytes: 200 * MEGABYTE, maxCompressionRatio: 200, ratioCheckedFromBytes: MEGABYTE};
export const NO_PROJECT_IN_ZIP = `The zip holds no JsEngine project: there is no ${PROJECT_MANIFEST_FILE} in it, or there is more than one.`;

function nameOnEveryComputer(name: string): string {
    return name.normalize("NFKC").replace(CHARACTERS_SOME_COMPUTERS_SKIP, "").replace(ENDINGS_SOME_COMPUTERS_DROP, "").toLowerCase();
}

function isInFolderLeftOut(path: string): boolean {
    return path.split(SEPARATOR).some(name => FOLDERS_LEFT_OUT.has(nameOnEveryComputer(name)));
}

export function isLeftOutOfProjectZips(path: string): boolean {
    const names = path.split(SEPARATOR), file = names[names.length - 1];
    return nameOnEveryComputer(names[0]) === GENERATED_FOLDER || isInFolderLeftOut(path) || FILES_LEFT_OUT.has(nameOnEveryComputer(file));
}

async function deflated(bytes: Uint8Array<ArrayBuffer>): Promise<Uint8Array> {
    return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream(DEFLATE_RAW))).arrayBuffer());
}

export async function projectZipOf(folderName: string, files: readonly ZippedFile[]): Promise<Uint8Array<ArrayBuffer>> {
    const kept = files.filter(({path}) => !isLeftOutOfProjectZips(path)), chunks: Uint8Array[] = [];
    const packed = new Map<Uint8Array, Uint8Array>();
    for (const {bytes} of kept) if (bytes.length > 0) packed.set(bytes, await deflated(bytes));
    const writer = new ZipWriter(chunk => chunks.push(chunk), bytes => packed.get(bytes)!);
    for (const {path, bytes, modifiedMs} of kept) writer.add({path: `${folderName}${SEPARATOR}${path}`, bytes, modified: new Date(modifiedMs), unixMode: READABLE_FILE});
    writer.finish();
    return new Uint8Array(await new Blob(chunks as Uint8Array<ArrayBuffer>[]).arrayBuffer());
}

function safePath(path: string): string {
    const inside = projectRelativePath(path), shown = oneLineText(path, MAX_SHOWN_PATH_CHARACTERS);
    if (inside === undefined) throw new ZipProblem(`${JSON.stringify(shown)} in the zip leads out of the project.`);
    if (holdsUnshowableCharacters(inside)) throw new ZipProblem(`${JSON.stringify(shown)} in the zip has a line break or another character that cannot be shown in its name.`);
    if (inside.length > MAX_PATH_CHARACTERS || inside.split(SEPARATOR).some(name => name.length > MAX_NAME_CHARACTERS)) throw new ZipProblem(`${JSON.stringify(shown)} in the zip has too long a name.`);
    return inside;
}

function isManifest(path: string): boolean {
    return path === PROJECT_MANIFEST_FILE || path.endsWith(SEPARATOR + PROJECT_MANIFEST_FILE);
}

function projectFolderIn(paths: readonly string[]): string {
    const manifests = paths.filter(isManifest), depths = manifests.map(path => path.split(SEPARATOR).length), outermost = manifests.filter((_, index) => depths[index] === Math.min(...depths));
    if (outermost.length !== 1) throw new ZipProblem(NO_PROJECT_IN_ZIP);
    return outermost[0].slice(0, outermost[0].length - PROJECT_MANIFEST_FILE.length);
}

function requireOneFilePerName(paths: readonly string[]): void {
    const seen = new Map<string, string>();
    for (const path of paths) {
        const key = path.normalize().toLowerCase(), other = seen.get(key);
        if (other !== undefined) throw new ZipProblem(`The zip holds both ${other} and ${path}, which some computers cannot tell apart.`);
        seen.set(key, path);
    }
}

export async function projectFilesInZip(zip: Uint8Array<ArrayBuffer>, limits: ZipLimits = PROJECT_ZIP_LIMITS): Promise<Readonly<Record<string, Uint8Array<ArrayBuffer>>>> {
    const listed = zipListing(zip, limits).map(entry => ({entry, path: entry.isFolder && entry.path.replace(/[\\/]+$/, "") === PROJECT_ROOT ? PROJECT_ROOT : safePath(entry.path)}));
    const files = listed.filter(({entry}) => !entry.isFolder);
    const unpackable = files.filter(({path}) => !isInFolderLeftOut(path));
    const folder = projectFolderIn(unpackable.map(({path}) => path));
    const own = unpackable.filter(({path}) => path.startsWith(folder)).map(({entry, path}): {readonly entry: ZipListing, readonly path: string} => ({entry, path: path.slice(folder.length)}))
        .filter(({path}) => !isLeftOutOfProjectZips(path));
    requireOneFilePerName(own.map(({path}) => path));
    const unpacked: Record<string, Uint8Array<ArrayBuffer>> = {};
    for (const {entry, path} of own) unpacked[path] = await entry.unpack();
    return unpacked;
}
