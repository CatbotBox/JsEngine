import {EASE_CURVE_FILE_SUFFIX} from "../../engine/animation/easeCurveFile";
import {SPRITE_ANIMATION_FILE_SUFFIX} from "../../engine/animation/spriteAnimationFile";
import {TEXT_ANIMATION_FILE_SUFFIX} from "../../engine/animation/textAnimationFile";
import {AUDIO_CLIP_FILE_SUFFIXES} from "../../engine/audio/audioClip";
import {AUDIO_CLIP_SIDECAR_SUFFIX} from "../../engine/audio/audioClipSidecar";
import {BLUEPRINT_FILE_SUFFIX, PROJECT_ENTRY_EXTENSIONS} from "../../engine/project/projectManifest";
import {SPRITE_IMAGE_SIDECAR_SUFFIX} from "../../engine/rendering/2d/spriteImageSidecar";
import {SPRITE_PATTERN_FILE_SUFFIX} from "../../engine/rendering/2d/spritePatternFile";
import {WGSL_FILE_SUFFIX} from "../../engine/rendering/shaderSource";
import {DATA_ASSET_FILE_SUFFIX} from "../../engine/scene/dataAssetDocument";
import type {EditorStorage} from "./editorStorage";
import {pictureOf} from "./fileTypePictures";
import type {BuiltInPicture} from "./fileTypePictures";
import {IMAGE_EXTENSIONS, MESH_EXTENSIONS, PREFAB_EXTENSION, SCENE_EXTENSION} from "./projectFiles";
import type {ProjectItemRef} from "./projectFiles";

export interface FileTypeIcon {
    readonly picture: string;
    readonly color: string;
}

export type FileTypeOrigin = "builtIn" | "added";

export interface FileTypeRow {
    readonly fileType: string;
    readonly icon: FileTypeIcon;
    readonly defaultIcon: FileTypeIcon;
    readonly text: string;
    readonly origin: FileTypeOrigin;
    readonly changed: boolean;
}

export const FILE_TYPE_ICONS_STORAGE_KEY = "jsengine.editor.fileTypeIcons";
export const FOLDER_FILE_TYPE = "folder";
export const OTHER_FILE_TYPE = "file";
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

interface FileTypeLook {
    readonly icon: FileTypeIcon;
    readonly text: string;
}

function lookOf(picture: BuiltInPicture, color: string, text: string): FileTypeLook {
    return {icon: {picture, color}, text};
}

export function suffixIconText(suffix: string): string {
    const parts = suffix.split(SUFFIX_START).filter(part => part.length > 0);
    return (parts[0] ?? suffix).toUpperCase().slice(0, MAX_ICON_TEXT_LENGTH);
}

function suffixLooks(suffixes: readonly string[], picture: BuiltInPicture, color: string): [string, FileTypeLook][] {
    return suffixes.map(suffix => [suffix, lookOf(picture, color, suffixIconText(suffix))]);
}

const OTHER_FILE_LOOK = lookOf("file", "#a3adbb", "FILE");

const BUILT_IN_LOOKS: ReadonlyMap<string, FileTypeLook> = new Map<string, FileTypeLook>([
    [FOLDER_FILE_TYPE, lookOf("folder", "#e0a84a", "DIR")],
    [OTHER_FILE_TYPE, OTHER_FILE_LOOK],
    [SCENE_EXTENSION, lookOf("mountain", "#4fb4e8", "SCN")],
    [PREFAB_EXTENSION, lookOf("package", "#6f8ef7", "PFB")],
    [DATA_ASSET_FILE_SUFFIX, lookOf("database", "#3ec2a6", "DATA")],
    [BLUEPRINT_FILE_SUFFIX, lookOf("workflow", "#9b7df3", "BLPR")],
    [SPRITE_PATTERN_FILE_SUFFIX, lookOf("layout-grid", "#8fd15c", "PAT")],
    [SPRITE_ANIMATION_FILE_SUFFIX, lookOf("clapperboard", "#e87cc2", "ANIM")],
    [TEXT_ANIMATION_FILE_SUFFIX, lookOf("film", "#e0607a", "TANM")],
    [EASE_CURVE_FILE_SUFFIX, lookOf("spline", "#d6cf55", "CRV")],
    [AUDIO_CLIP_SIDECAR_SUFFIX, lookOf("audio-lines", "#94a8e6", "CLIP")],
    [SPRITE_IMAGE_SIDECAR_SUFFIX, lookOf("file-image", "#94a8e6", "SPR")],
    ...suffixLooks(MESH_EXTENSIONS, "box", "#b97ef0"),
    [MTL_SUFFIX, lookOf("palette", "#dd9ee6", "MTL")],
    ...suffixLooks(IMAGE_EXTENSIONS, "file-image", "#5ec982"),
    ...suffixLooks(AUDIO_CLIP_FILE_SUFFIXES, "file-audio", "#4ab9cc"),
    ...suffixLooks(PROJECT_ENTRY_EXTENSIONS, "file-code", "#f2d35b"),
    [JSON_SUFFIX, lookOf("file-json", "#f09a55", "JSON")],
    [WGSL_FILE_SUFFIX, lookOf("cpu", "#ff6bd0", "WGSL")],
    [CSS_SUFFIX, lookOf("paintbrush", "#57c7f0", "CSS")],
    [HTML_SUFFIX, lookOf("code-xml", "#f07848", "HTML")],
    [MARKDOWN_SUFFIX, lookOf("file-text", "#a8c0e0", "MD")],
    [TEXT_SUFFIX, lookOf("file-text", "#c8c8c8", "TXT")],
]);

export function builtInFileTypes(): readonly string[] {
    return [...BUILT_IN_LOOKS.keys()];
}

export function isSuffixFileType(fileType: string): boolean {
    return fileType.startsWith(SUFFIX_START);
}

export function normalizedSuffix(typed: string): string {
    return typed.trim().toLowerCase();
}

export function iconColorOf(typed: string): string | undefined {
    const color = typed.trim().toLowerCase();
    return HEX_COLOR.test(color) ? color : undefined;
}

function sameIcon(a: FileTypeIcon, b: FileTypeIcon): boolean {
    return a.picture === b.picture && a.color === b.color;
}

function addedLookOf(suffix: string): FileTypeLook {
    return {icon: OTHER_FILE_LOOK.icon, text: suffixIconText(suffix)};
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

function storedTextOf(value: unknown): string | undefined {
    return typeof value === "string" ? value : undefined;
}

function storedIconOf(value: unknown, defaultIcon: FileTypeIcon): FileTypeIcon | undefined {
    if (!isRecord(value)) return undefined;
    const storedPicture = storedTextOf(value.picture), storedColor = storedTextOf(value.color) ?? storedTextOf(value.background);
    const picture = storedPicture === undefined ? undefined : pictureOf(storedPicture);
    const color = storedColor === undefined ? undefined : iconColorOf(storedColor);
    if (picture === undefined && color === undefined) return undefined;
    const icon = {picture: picture ?? defaultIcon.picture, color: color ?? defaultIcon.color};
    return sameIcon(icon, defaultIcon) ? undefined : icon;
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
    const validAdded = [...new Set(added.map(normalizedSuffix))].filter(suffix => suffixShapeProblem(suffix) === undefined && !BUILT_IN_LOOKS.has(suffix));
    const icons = new Map<string, FileTypeIcon>();
    for (const [fileType, value] of Object.entries(isRecord(data.icons) ? data.icons : {})) {
        const defaultLook = BUILT_IN_LOOKS.get(fileType) ?? (validAdded.includes(fileType) ? addedLookOf(fileType) : undefined);
        const icon = defaultLook === undefined ? undefined : storedIconOf(value, defaultLook.icon);
        if (icon !== undefined) icons.set(fileType, icon);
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
        const builtIn = [...BUILT_IN_LOOKS].map(([fileType, look]) => this.rowOf(fileType, look, "builtIn"));
        return [...builtIn, ...this._added.map(suffix => this.rowOf(suffix, addedLookOf(suffix), "added"))];
    }

    public has(fileType: string): boolean {
        this.loaded();
        return BUILT_IN_LOOKS.has(fileType) || this._added.includes(fileType);
    }

    public iconOf(fileType: string): FileTypeIcon {
        this.loaded();
        return this._changed.get(fileType) ?? this.defaultLookOf(fileType)?.icon ?? this.iconOf(OTHER_FILE_TYPE);
    }

    public textOf(fileType: string): string {
        this.loaded();
        return (this.defaultLookOf(fileType) ?? OTHER_FILE_LOOK).text;
    }

    public textOfItem(item: ProjectItemRef): string {
        return this.textOf(this.fileTypeOfItem(item));
    }

    public fileTypeOfItem(item: ProjectItemRef): string {
        return item.kind === "folder" ? FOLDER_FILE_TYPE : this.fileTypeOfPath(item.path);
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
        return this.iconOf(this.fileTypeOfItem(item));
    }

    public isChanged(fileType: string): boolean {
        this.loaded();
        return this._changed.has(fileType);
    }

    public setIcon(fileType: string, icon: FileTypeIcon): void {
        const defaultIcon = this.has(fileType) ? this.defaultLookOf(fileType)?.icon : undefined;
        const picture = pictureOf(icon.picture), color = iconColorOf(icon.color);
        if (defaultIcon === undefined || picture === undefined || color === undefined) return;
        const wanted = {picture, color};
        if (sameIcon(wanted, this.iconOf(fileType))) return;
        if (sameIcon(wanted, defaultIcon)) this._changed.delete(fileType);
        else this._changed.set(fileType, wanted);
        this.saved();
    }

    public setPicture(fileType: string, picture: string): void {
        this.setIcon(fileType, {...this.iconOf(fileType), picture});
    }

    public setColor(fileType: string, color: string): void {
        this.setIcon(fileType, {...this.iconOf(fileType), color});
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

    private rowOf(fileType: string, look: FileTypeLook, origin: FileTypeOrigin): FileTypeRow {
        const changed = this._changed.get(fileType);
        return {fileType, icon: changed ?? look.icon, defaultIcon: look.icon, text: look.text, origin, changed: changed !== undefined};
    }

    private defaultLookOf(fileType: string): FileTypeLook | undefined {
        return BUILT_IN_LOOKS.get(fileType) ?? (this._added.includes(fileType) ? addedLookOf(fileType) : undefined);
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
        this._suffixesLongestFirst = [...BUILT_IN_LOOKS.keys(), ...this._added].filter(isSuffixFileType).sort((a, b) => b.length - a.length);
        this._version++;
    }
}
