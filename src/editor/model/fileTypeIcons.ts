import {EASE_CURVE_FILE_SUFFIX} from "../../engine/animation/easeCurveFile";
import {SPRITE_ANIMATION_FILE_SUFFIX} from "../../engine/animation/spriteAnimationFile";
import {TEXT_ANIMATION_FILE_SUFFIX} from "../../engine/animation/textAnimationFile";
import {AUDIO_CLIP_FILE_SUFFIXES} from "../../engine/audio/audioClip";
import {AUDIO_CLIP_SIDECAR_SUFFIX} from "../../engine/audio/audioClipSidecar";
import {PROJECT_ENTRY_EXTENSIONS} from "../../engine/project/projectManifest";
import {SPRITE_PATTERN_FILE_SUFFIX} from "../../engine/rendering/2d/spritePatternFile";
import {WGSL_FILE_SUFFIX} from "../../engine/rendering/shaderSource";
import {DATA_ASSET_FILE_SUFFIX} from "../../engine/scene/dataAssetDocument";
import type {EditorStorage} from "./editorStorage";
import {IMAGE_EXTENSIONS, MESH_EXTENSIONS, PREFAB_EXTENSION, SCENE_EXTENSION} from "./projectFiles";
import type {ProjectItemRef} from "./projectFiles";

export interface FileTypeIcon {
    readonly text: string;
    readonly background: string;
}

export type FileTypeOrigin = "builtIn" | "added";

export interface FileTypeRow {
    readonly fileType: string;
    readonly icon: FileTypeIcon;
    readonly defaultIcon: FileTypeIcon;
    readonly origin: FileTypeOrigin;
    readonly changed: boolean;
}

export const FILE_TYPE_ICONS_STORAGE_KEY = "jsengine.editor.fileTypeIcons";
export const FOLDER_FILE_TYPE = "folder";
export const OTHER_FILE_TYPE = "file";
export const BLUEPRINT_FILE_SUFFIX = ".blueprint.json";
export const MAX_ICON_TEXT_LENGTH = 4;
export const SUFFIX_START = ".";

const MTL_SUFFIX = ".mtl";
const JSON_SUFFIX = ".json";
const MARKDOWN_SUFFIX = ".md";
const TEXT_SUFFIX = ".txt";
const CSS_SUFFIX = ".css";
const HTML_SUFFIX = ".html";
const HEX_COLOR = /^#[0-9a-f]{6}$/;
const PATH_SEPARATORS = /[\\/]/;
const FIRST_VERSION = 0;

function iconOf(text: string, background: string): FileTypeIcon {
    return {text, background};
}

export function suffixIconText(suffix: string): string {
    const parts = suffix.split(SUFFIX_START).filter(part => part.length > 0);
    return (parts[0] ?? suffix).toUpperCase().slice(0, MAX_ICON_TEXT_LENGTH);
}

function suffixIcons(suffixes: readonly string[], background: string): [string, FileTypeIcon][] {
    return suffixes.map(suffix => [suffix, iconOf(suffixIconText(suffix), background)]);
}

const OTHER_FILE_ICON = iconOf("FILE", "#2a3445");

const BUILT_IN_ICONS: ReadonlyMap<string, FileTypeIcon> = new Map<string, FileTypeIcon>([
    [FOLDER_FILE_TYPE, iconOf("DIR", "#5a4a1f")],
    [OTHER_FILE_TYPE, OTHER_FILE_ICON],
    [SCENE_EXTENSION, iconOf("SCN", "#1f4a6b")],
    [PREFAB_EXTENSION, iconOf("PFB", "#24508a")],
    [DATA_ASSET_FILE_SUFFIX, iconOf("DATA", "#1f5a55")],
    [BLUEPRINT_FILE_SUFFIX, iconOf("BLPR", "#2d3a8a")],
    [SPRITE_PATTERN_FILE_SUFFIX, iconOf("PAT", "#3a5a2d")],
    [SPRITE_ANIMATION_FILE_SUFFIX, iconOf("ANIM", "#5a2d4a")],
    [TEXT_ANIMATION_FILE_SUFFIX, iconOf("TANM", "#6b2d33")],
    [EASE_CURVE_FILE_SUFFIX, iconOf("CRV", "#1f3f6b")],
    [AUDIO_CLIP_SIDECAR_SUFFIX, iconOf("CLIP", "#3a3f5a")],
    ...suffixIcons(MESH_EXTENSIONS, "#4a2d6b"),
    [MTL_SUFFIX, iconOf("MTL", "#3f2d5a")],
    ...suffixIcons(IMAGE_EXTENSIONS, "#2d5a3a"),
    ...suffixIcons(AUDIO_CLIP_FILE_SUFFIXES, "#2d4a5a"),
    ...suffixIcons(PROJECT_ENTRY_EXTENSIONS, "#6b4a1f"),
    [JSON_SUFFIX, iconOf("JSON", "#5a5a1f")],
    [WGSL_FILE_SUFFIX, iconOf("WGSL", "#6b1f3f")],
    [CSS_SUFFIX, iconOf("CSS", "#1f5a6b")],
    [HTML_SUFFIX, iconOf("HTML", "#6b3a1f")],
    [MARKDOWN_SUFFIX, iconOf("MD", "#404a5a")],
    [TEXT_SUFFIX, iconOf("TXT", "#4a4a4a")],
]);

export function builtInFileTypes(): readonly string[] {
    return [...BUILT_IN_ICONS.keys()];
}

export function isSuffixFileType(fileType: string): boolean {
    return fileType.startsWith(SUFFIX_START);
}

export function normalizedSuffix(typed: string): string {
    return typed.trim().toLowerCase();
}

export function iconTextOf(typed: string): string | undefined {
    const text = typed.trim().slice(0, MAX_ICON_TEXT_LENGTH);
    return text.length === 0 ? undefined : text;
}

export function iconBackgroundOf(typed: string): string | undefined {
    const background = typed.trim().toLowerCase();
    return HEX_COLOR.test(background) ? background : undefined;
}

function sameIcon(a: FileTypeIcon, b: FileTypeIcon): boolean {
    return a.text === b.text && a.background === b.background;
}

function addedIconOf(suffix: string): FileTypeIcon {
    return iconOf(suffixIconText(suffix), OTHER_FILE_ICON.background);
}

function suffixShapeProblem(suffix: string): string | undefined {
    if (suffix.length === 0) return "Type a file suffix such as .txt";
    if (!suffix.startsWith(SUFFIX_START)) return `A file suffix starts with "${SUFFIX_START}"`;
    if (suffix.length === SUFFIX_START.length) return "A file suffix needs a name after the dot";
    if (PATH_SEPARATORS.test(suffix)) return "A file suffix cannot contain / or \\";
    return undefined;
}

interface StoredIcons {
    readonly icons: ReadonlyMap<string, FileTypeIcon>;
    readonly added: readonly string[];
}

const NO_STORED_ICONS: StoredIcons = {icons: new Map(), added: []};

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function storedIconOf(value: unknown): FileTypeIcon | undefined {
    if (!isRecord(value) || typeof value.text !== "string" || typeof value.background !== "string") return undefined;
    const text = iconTextOf(value.text), background = iconBackgroundOf(value.background);
    return text === undefined || background === undefined ? undefined : iconOf(text, background);
}

function parsedJson(text: string): unknown {
    try {
        return JSON.parse(text);
    } catch {
        return undefined;
    }
}

function storedIconsOf(text: string | null): StoredIcons {
    const data = text === null ? undefined : parsedJson(text);
    if (!isRecord(data)) return NO_STORED_ICONS;
    const added = Array.isArray(data.added) ? data.added.filter((suffix): suffix is string => typeof suffix === "string") : [];
    const validAdded = [...new Set(added.map(normalizedSuffix))].filter(suffix => suffixShapeProblem(suffix) === undefined && !BUILT_IN_ICONS.has(suffix));
    const known = new Set([...BUILT_IN_ICONS.keys(), ...validAdded]);
    const icons = new Map<string, FileTypeIcon>();
    for (const [fileType, value] of Object.entries(isRecord(data.icons) ? data.icons : {})) {
        const icon = storedIconOf(value);
        if (icon !== undefined && known.has(fileType)) icons.set(fileType, icon);
    }
    return {icons, added: validAdded};
}

export class FileTypeIcons {
    private _readFrom: EditorStorage | undefined;
    private _changed = new Map<string, FileTypeIcon>();
    private _added: string[] = [];
    private _suffixesLongestFirst: readonly string[] = [];
    private _version = FIRST_VERSION;

    public constructor(private readonly _storage: () => EditorStorage) {
    }

    public get version(): number {
        this.loaded();
        return this._version;
    }

    public rows(): FileTypeRow[] {
        this.loaded();
        const builtIn = [...BUILT_IN_ICONS].map(([fileType, defaultIcon]) => this.rowOf(fileType, defaultIcon, "builtIn"));
        return [...builtIn, ...this._added.map(suffix => this.rowOf(suffix, addedIconOf(suffix), "added"))];
    }

    public has(fileType: string): boolean {
        this.loaded();
        return BUILT_IN_ICONS.has(fileType) || this._added.includes(fileType);
    }

    public iconOf(fileType: string): FileTypeIcon {
        this.loaded();
        return this._changed.get(fileType) ?? this.defaultIconOf(fileType) ?? this.iconOf(OTHER_FILE_TYPE);
    }

    public fileTypeOfPath(path: string): string {
        const lower = path.toLowerCase();
        this.loaded();
        return this._suffixesLongestFirst.find(suffix => lower.endsWith(suffix)) ?? OTHER_FILE_TYPE;
    }

    public iconOfPath(path: string): FileTypeIcon {
        return this.iconOf(this.fileTypeOfPath(path));
    }

    public iconOfItem(item: ProjectItemRef): FileTypeIcon {
        return item.kind === "folder" ? this.iconOf(FOLDER_FILE_TYPE) : this.iconOfPath(item.path);
    }

    public isChanged(fileType: string): boolean {
        this.loaded();
        return this._changed.has(fileType);
    }

    public setIcon(fileType: string, icon: FileTypeIcon): void {
        const defaultIcon = this.has(fileType) ? this.defaultIconOf(fileType) : undefined;
        const text = iconTextOf(icon.text), background = iconBackgroundOf(icon.background);
        if (defaultIcon === undefined || text === undefined || background === undefined) return;
        const wanted = iconOf(text, background);
        if (sameIcon(wanted, this.iconOf(fileType))) return;
        if (sameIcon(wanted, defaultIcon)) this._changed.delete(fileType);
        else this._changed.set(fileType, wanted);
        this.saved();
    }

    public setText(fileType: string, typed: string): void {
        this.setIcon(fileType, {...this.iconOf(fileType), text: typed});
    }

    public setBackground(fileType: string, background: string): void {
        this.setIcon(fileType, {...this.iconOf(fileType), background});
    }

    public addProblem(typed: string): string | undefined {
        const suffix = normalizedSuffix(typed);
        return suffixShapeProblem(suffix) ?? (this.has(suffix) ? `"${suffix}" is already listed` : undefined);
    }

    public add(typed: string): string | undefined {
        const problem = this.addProblem(typed);
        if (problem !== undefined) return problem;
        this._added.push(normalizedSuffix(typed));
        this.saved();
        return undefined;
    }

    public remove(fileType: string): void {
        this.loaded();
        if (!this._added.includes(fileType)) return;
        this._added = this._added.filter(suffix => suffix !== fileType);
        this._changed.delete(fileType);
        this.saved();
    }

    public reset(fileType: string): void {
        if (!this.isChanged(fileType)) return;
        this._changed.delete(fileType);
        this.saved();
    }

    public resetAll(): void {
        this.loaded();
        if (this._changed.size === 0 && this._added.length === 0) return;
        this._changed.clear();
        this._added = [];
        this.saved();
    }

    private rowOf(fileType: string, defaultIcon: FileTypeIcon, origin: FileTypeOrigin): FileTypeRow {
        const changed = this._changed.get(fileType);
        return {fileType, icon: changed ?? defaultIcon, defaultIcon, origin, changed: changed !== undefined};
    }

    private defaultIconOf(fileType: string): FileTypeIcon | undefined {
        return BUILT_IN_ICONS.get(fileType) ?? (this._added.includes(fileType) ? addedIconOf(fileType) : undefined);
    }

    private loaded(): void {
        const storage = this._storage();
        if (this._readFrom === storage) return;
        this._readFrom = storage;
        const stored = storedIconsOf(storage.read(FILE_TYPE_ICONS_STORAGE_KEY));
        this._changed = new Map(stored.icons);
        this._added = [...stored.added];
        this.changedTypes();
    }

    private saved(): void {
        const icons = Object.fromEntries(this._changed);
        this._storage().write(FILE_TYPE_ICONS_STORAGE_KEY, JSON.stringify({icons, added: this._added}));
        this.changedTypes();
    }

    private changedTypes(): void {
        this._suffixesLongestFirst = [...BUILT_IN_ICONS.keys(), ...this._added].filter(isSuffixFileType).sort((a, b) => b.length - a.length);
        this._version++;
    }
}
