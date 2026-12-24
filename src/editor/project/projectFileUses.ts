import {SPRITE_ANIMATION_FILE_SUFFIX} from "../../engine/animation/spriteAnimationFile";
import {AUDIO_CLIP_SIDECAR_SUFFIX} from "../../engine/audio/audioClipSidecar";
import {BLUEPRINT_FILE_SUFFIX, PROJECT_ENTRY_EXTENSIONS, PROJECT_MANIFEST_FILE, SCENE_FILE_SUFFIX} from "../../engine/project/projectManifest";
import {SPRITE_IMAGE_SIDECAR_SUFFIX} from "../../engine/rendering/2d/spriteImageSidecar";
import {DATA_ASSET_FILE_SUFFIX} from "../../engine/scene/dataAssetDocument";
import {PREFAB_FILE_SUFFIX} from "../../engine/scene/fieldSchema";
import {projectFileVersionOf} from "./projectFileVersions";
import type {ProjectFileVersion} from "./projectFileVersions";

export interface CodeLine {
    readonly path: string;
    readonly line: number;
}

export interface VersionedPath {
    readonly path: string;
    readonly version: ProjectFileVersion;
}

export interface FoundFileUses {
    readonly dataFiles: readonly VersionedPath[];
    readonly codeLines: readonly CodeLine[];
}

export interface UnsavedEdits {
    readonly path: string;
    readonly editorOrNone?: {readonly id: number; readonly name: string};
}

export interface ProjectFileUses extends FoundFileUses {
    readonly unsavedEdits: readonly UnsavedEdits[];
}

export interface ProjectFileContents {
    readonly path: string;
    readonly contents: Uint8Array;
}

export interface RenamedPaths {
    readonly text: string;
    readonly renamedCount: number;
    readonly alreadyNamed: readonly number[];
}

export const NO_FILE_USES: ProjectFileUses = {dataFiles: [], codeLines: [], unsavedEdits: []};

const PATH_SEPARATOR = "/";
const LINE_BREAK = "\n";
const ESCAPE = "\\";
const FIRST_LINE = 1;
const JSON_SUFFIX = ".json";
const BUILT_FOLDERS: readonly string[] = ["generated", "dist"];
const DATA_FILE_SUFFIXES: readonly string[] = [SCENE_FILE_SUFFIX, PREFAB_FILE_SUFFIX, DATA_ASSET_FILE_SUFFIX, SPRITE_ANIMATION_FILE_SUFFIX, BLUEPRINT_FILE_SUFFIX];
const ASSET_SETTINGS_SUFFIXES: readonly string[] = [SPRITE_IMAGE_SIDECAR_SUFFIX, AUDIO_CLIP_SIDECAR_SUFFIX];
const CODE_SUFFIXES: readonly string[] = [...PROJECT_ENTRY_EXTENSIONS, JSON_SUFFIX];
const JSON_TEXT = /"(?:[^"\\]|\\.)*"/g;
const QUOTE = /["'`]/g;

function hasSuffix(path: string, suffixes: readonly string[]): boolean {
    const lower = path.toLowerCase();
    return suffixes.some(suffix => lower.endsWith(suffix));
}

function isInside(folder: string, path: string): boolean {
    return path.startsWith(folder + PATH_SEPARATOR);
}

export function isProjectDataFile(path: string): boolean {
    return path === PROJECT_MANIFEST_FILE || hasSuffix(path, DATA_FILE_SUFFIXES);
}

export function mayNameProjectFiles(path: string): boolean {
    return hasSuffix(path, CODE_SUFFIXES) && !hasSuffix(path, ASSET_SETTINGS_SUFFIXES) && !BUILT_FOLDERS.some(folder => isInside(folder, path));
}

export function filesUnder(paths: readonly string[], files: readonly string[]): Set<string> {
    return new Set(files.filter(file => paths.some(path => file === path || isInside(path, file))));
}

function valueOf(quoted: string): string | undefined {
    if (!quoted.includes(ESCAPE)) return quoted.slice(1, -1);
    try {
        return JSON.parse(quoted) as string;
    } catch {
        return undefined;
    }
}

export function namesAny(json: string, files: ReadonlySet<string>): boolean {
    for (const [quoted] of json.matchAll(JSON_TEXT)) {
        const value = valueOf(quoted);
        if (value !== undefined && files.has(value)) return true;
    }
    return false;
}

export function withRenamedPaths(json: string, renamed: ReadonlyMap<string, string>, left: readonly number[]): RenamedPaths {
    const targets = new Set(renamed.values()), alreadyNamed: number[] = [];
    let named = 0, found = 0;
    const text = json.replace(JSON_TEXT, quoted => {
        const value = valueOf(quoted), target = value === undefined ? undefined : renamed.get(value);
        if (target !== undefined && !left.includes(found++)) {
            named++;
            return JSON.stringify(target);
        }
        if (value !== undefined && targets.has(value)) alreadyNamed.push(named++);
        return quoted;
    });
    return {text, renamedCount: named - alreadyNamed.length, alreadyNamed};
}

function quotesAny(line: string, files: ReadonlySet<string>): boolean {
    for (const {0: quote, index} of line.matchAll(QUOTE)) {
        const start = index + quote.length, end = line.indexOf(quote, start);
        if (end > start && files.has(line.slice(start, end))) return true;
    }
    return false;
}

export function textOfFile(contents: Uint8Array): string {
    return new TextDecoder("utf-8", {ignoreBOM: true}).decode(contents);
}

export async function fileUsesIn(read: readonly ProjectFileContents[], files: ReadonlySet<string>): Promise<FoundFileUses> {
    const data = read.filter(({path}) => isProjectDataFile(path)), code = read.filter(({path}) => !isProjectDataFile(path));
    return {
        dataFiles: await Promise.all(data.filter(({contents}) => namesAny(textOfFile(contents), files)).map(async ({path, contents}) => ({path, version: await projectFileVersionOf(contents)}))),
        codeLines: code.flatMap(({path, contents}) => textOfFile(contents).split(LINE_BREAK).flatMap((line, index) => quotesAny(line, files) ? [{path, line: index + FIRST_LINE}] : [])),
    };
}
