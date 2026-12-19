import {SPRITE_IMAGE_ASSET_TYPE} from "../../engine/rendering/2d/spriteImageAssetType";
import {TARGET_DEFAULT_BACKENDS, TARGET_RENDER_BACKENDS} from "../../engine/project/projectTargets";
import type {ProjectTarget} from "../../engine/project/projectTargets";
import {projectFileKind} from "./projectFiles";
import {DEFAULT_TARGET_SETTING} from "./projectManifestEdits";
import type {ProjectSettingsModel} from "./projectSettingsModel";
import {INVALID_TEXT, MISSING_SUFFIX, NO_SPLASH_IMAGE_LABEL, NO_START_SCENE_LABEL, SAVING_TEXT, UNSAVED_TEXT, UNSUPPORTED_SUFFIX} from "./projectSettingsTexts";

export interface SettingsChoice {
    readonly value: string;
    readonly label: string;
}

export const NO_CHOICE = "";

const LIST_SEPARATOR = ",";
const LIST_TEXT_SEPARATOR = ", ";
const NOTHING_TO_SAY = "";

export function sortedProjectPaths(paths: Iterable<string>, keep: (path: string) => boolean): string[] {
    return [...paths].filter(keep).sort((a, b) => a.localeCompare(b));
}

function projectPathChoices(paths: readonly string[], current: string, noneLabel: string): SettingsChoice[] {
    return [
        {value: NO_CHOICE, label: noneLabel},
        ...(current.length > 0 && !paths.includes(current) ? [{value: current, label: current + MISSING_SUFFIX}] : []),
        ...paths.map(path => ({value: path, label: path})),
    ];
}

export function startSceneChoices(projectFiles: ReadonlySet<string>, current: string): SettingsChoice[] {
    return projectPathChoices(sortedProjectPaths(projectFiles, path => projectFileKind(path) === "scene"), current, NO_START_SCENE_LABEL);
}

function isSplashImagePath(path: string): boolean {
    const lower = path.toLowerCase();
    return SPRITE_IMAGE_ASSET_TYPE.fileSuffixes.some(suffix => lower.endsWith(suffix));
}

export function splashImageChoices(projectFiles: ReadonlySet<string>, current: string): SettingsChoice[] {
    return projectPathChoices(sortedProjectPaths(projectFiles, isSplashImagePath), current, NO_SPLASH_IMAGE_LABEL);
}

export function backendChoices(target: ProjectTarget, current: string): SettingsChoice[] {
    const allowed: readonly string[] = TARGET_RENDER_BACKENDS[target];
    const unsupported = current === DEFAULT_TARGET_SETTING || allowed.includes(current) ? [] : [{value: current, label: current + UNSUPPORTED_SUFFIX}];
    return [
        {value: DEFAULT_TARGET_SETTING, label: `Default (${TARGET_DEFAULT_BACKENDS[target]})`},
        ...allowed.map(backend => ({value: backend, label: backend})),
        ...unsupported,
    ];
}

export function projectSettingsStatusText(model: ProjectSettingsModel): string {
    if (model.saving) return SAVING_TEXT;
    if (!model.dirty) return NOTHING_TO_SAY;
    return model.savable ? UNSAVED_TEXT : INVALID_TEXT;
}

export function listFieldText(values: readonly string[]): string {
    return values.join(LIST_TEXT_SEPARATOR);
}

export function listFieldValues(text: string): string[] {
    return text.split(LIST_SEPARATOR).map(value => value.trim()).filter(value => value.length > 0);
}
