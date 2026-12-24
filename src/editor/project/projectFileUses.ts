import {SPRITE_ANIMATION_FILE_SUFFIX} from "../../engine/animation/spriteAnimationFile";
import {AUDIO_CLIP_SIDECAR_SUFFIX} from "../../engine/audio/audioClipSidecar";
import {BLUEPRINT_FILE_SUFFIX, PROJECT_ENTRY_EXTENSIONS, PROJECT_MANIFEST_FILE, SCENE_FILE_SUFFIX} from "../../engine/project/projectManifest";
import {SPRITE_IMAGE_SIDECAR_SUFFIX} from "../../engine/rendering/2d/spriteImageSidecar";
import {DATA_ASSET_FILE_SUFFIX} from "../../engine/scene/dataAssetDocument";
import {PREFAB_FILE_SUFFIX} from "../../engine/scene/fieldSchema";

export interface CodeLine {
    readonly path: string;
    readonly line: number;
}

export interface ProjectFileUses {
    readonly dataFiles: readonly string[];
    readonly codeLines: readonly CodeLine[];
}

export interface ProjectText {
    readonly path: string;
    readonly text: string;
}

export const NO_FILE_USES: ProjectFileUses = {dataFiles: [], codeLines: []};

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

function namesAny(json: string, files: ReadonlySet<string>): boolean {
    for (const [quoted] of json.matchAll(JSON_TEXT)) {
        const value = valueOf(quoted);
        if (value !== undefined && files.has(value)) return true;
    }
    return false;
}

function quotesAny(line: string, files: ReadonlySet<string>): boolean {
    for (const {0: quote, index} of line.matchAll(QUOTE)) {
        const start = index + quote.length, end = line.indexOf(quote, start);
        if (end > start && files.has(line.slice(start, end))) return true;
    }
    return false;
}

export function fileUsesIn(texts: readonly ProjectText[], files: ReadonlySet<string>): ProjectFileUses {
    const [data, code] = [texts.filter(({path}) => isProjectDataFile(path)), texts.filter(({path}) => !isProjectDataFile(path))];
    return {
        dataFiles: data.filter(({text}) => namesAny(text, files)).map(({path}) => path),
        codeLines: code.flatMap(({path, text}) => text.split(LINE_BREAK).flatMap((line, index) => quotesAny(line, files) ? [{path, line: index + FIRST_LINE}] : [])),
    };
}
