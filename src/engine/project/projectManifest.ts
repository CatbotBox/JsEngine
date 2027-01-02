import {DATA_ASSET_FILE_SUFFIX} from "../scene/dataAssetDocument";
import {GAME_ORIENTATIONS, isGameOrientation} from "./gameOrientation";
import type {GameOrientation} from "./gameOrientation";
import {PREFAB_FILE_SUFFIX} from "../scene/fieldSchema";
import {hostedProjectsProblems, PROJECTS_MANIFEST_KEY} from "./hostedProjectPaths";
import {projectFileExtension, projectRelativePath} from "./projectPaths";
import {SPLASH_MANIFEST_KEY, splashProblems} from "./projectSplash";
import type {ProjectSplash} from "./projectSplash";
import {TARGETS_MANIFEST_KEY} from "./projectTargets";
import {targetsProblems} from "./projectTargetsValidation";
import type {ProjectTargets} from "./projectTargets";
import {UI_FONT_MANIFEST_KEY, uiFontProblems} from "./projectUiFont";
import type {ProjectUiFont} from "./projectUiFont";
import {characterCount, holdsUnshowableCharacters, oneLineText} from "./oneLineText";

export const MAX_PROJECT_NAME_CHARACTERS = 80;
export const PROJECT_MANIFEST_FILE = "jsengine.project.json";
export const PROJECT_ENTRY_EXTENSIONS: readonly string[] = [".ts", ".tsx", ".js", ".mjs"];
export const SCENE_FILE_SUFFIX = ".scene.json";
export const BLUEPRINT_FILE_SUFFIX = ".blueprint.json";
export const SCHEMAS_MANIFEST_KEY = "schemas";
export const SYSTEMS_MANIFEST_KEY = "systems";
export const KEEP_MANIFEST_KEY = "keep";
export const KEEP_SCREEN_ON_MANIFEST_KEY = "keepScreenOn";
export const DEFAULT_KEEP_SCREEN_ON = true;
export const ORIENTATION_MANIFEST_KEY = "orientation";
export const INCLUDE_LIST_KEY = "include";
export const EXCLUDE_LIST_KEY = "exclude";

const MAX_PROBLEM_CHARACTERS = 400;
const PROJECT_DATA_DOCUMENT_SUFFIXES: readonly string[] = [SCENE_FILE_SUFFIX, PREFAB_FILE_SUFFIX, DATA_ASSET_FILE_SUFFIX];

export function isProjectDataDocument(path: string): boolean {
    const lower = path.toLowerCase();
    return PROJECT_DATA_DOCUMENT_SUFFIXES.some(suffix => lower.endsWith(suffix));
}

export interface ProjectResourceBinding {
    readonly type: string;
    readonly path: string;
}

export interface GeneratedListSettings {
    readonly exclude: readonly string[];
}

export interface SystemListSettings extends GeneratedListSettings {
    readonly include: readonly string[];
}

export interface ProjectManifest {
    readonly name: string;
    readonly entry?: string;
    readonly startScene?: string;
    readonly resources?: readonly ProjectResourceBinding[];
    readonly schemas?: GeneratedListSettings;
    readonly systems?: SystemListSettings;
    readonly keep?: readonly string[];
    readonly targets?: ProjectTargets;
    readonly uiFont?: ProjectUiFont;
    readonly splash?: ProjectSplash;
    readonly editorExtensions?: string;
    readonly projects?: readonly string[];
    readonly keepScreenOn?: boolean;
    readonly orientation?: GameOrientation;
}

export type ProjectManifestValidation =
    | {readonly ok: true; readonly manifest: ProjectManifest}
    | {readonly ok: false; readonly problems: readonly string[]};

type ManifestFields = {readonly [key: string]: unknown};

function isManifestObject(value: unknown): value is ManifestFields {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function codeModuleProblems(key: string, value: unknown, fileExists: ((path: string) => boolean) | undefined): {readonly path?: string, readonly problems: string[]} {
    if (typeof value !== "string" || value.trim().length === 0) return {problems: [`"${key}" must be a non-empty string path, got ${JSON.stringify(value)}`]};
    const path = projectRelativePath(value.trim());
    if (path === undefined) return {problems: [`"${key}" ${JSON.stringify(value)} must be a relative path that stays inside the project folder`]};
    const problems: string[] = [];
    if (!PROJECT_ENTRY_EXTENSIONS.includes(projectFileExtension(path))) {
        problems.push(`"${key}" ${JSON.stringify(value)} must name a ${PROJECT_ENTRY_EXTENSIONS.join(", ")} module`);
    } else if (fileExists !== undefined && !fileExists(path)) {
        problems.push(`"${key}" names ${path}, which does not exist in the project folder`);
    }
    return {path, problems};
}

function entryProblems(value: unknown, entryExists: ((path: string) => boolean) | undefined): {readonly entry?: string, readonly problems: string[]} {
    if (value === undefined) return {problems: []};
    const checked = codeModuleProblems("entry", value, entryExists);
    return {entry: checked.path, problems: checked.problems};
}

function editorExtensionsProblems(value: unknown, fileExists: ((path: string) => boolean) | undefined): {readonly editorExtensions?: string, readonly problems: string[]} {
    if (value === undefined) return {problems: []};
    const checked = codeModuleProblems("editorExtensions", value, fileExists);
    return {editorExtensions: checked.path, problems: checked.problems};
}

function startSceneProblems(value: unknown): {readonly startScene?: string, readonly problems: string[]} {
    if (value === undefined) return {problems: []};
    if (typeof value !== "string" || value.trim().length === 0) return {problems: [`"startScene" must be a non-empty string path when present, got ${JSON.stringify(value)}`]};
    const startScene = projectRelativePath(value.trim());
    if (startScene === undefined) return {problems: [`"startScene" ${JSON.stringify(value)} must be a relative path that stays inside the project folder`]};
    if (!startScene.toLowerCase().endsWith(SCENE_FILE_SUFFIX)) return {problems: [`"startScene" ${JSON.stringify(value)} must name a ${SCENE_FILE_SUFFIX} file`]};
    return {startScene, problems: []};
}

function trimmedNonEmpty(value: unknown): string | undefined {
    return typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
}

function resourcePathOf(value: unknown, label: string): {readonly path?: string, readonly problem?: string} {
    const text = trimmedNonEmpty(value);
    if (text === undefined) return {problem: `${label} must be a non-empty string path, got ${JSON.stringify(value)}`};
    const path = projectRelativePath(text);
    if (path === undefined) return {problem: `${label} ${JSON.stringify(value)} must be a relative path that stays inside the project folder`};
    if (!path.toLowerCase().endsWith(DATA_ASSET_FILE_SUFFIX)) return {problem: `${label} ${JSON.stringify(value)} must name a ${DATA_ASSET_FILE_SUFFIX} file`};
    return {path};
}

function resourceBindingProblems(value: unknown, index: number, boundTypes: Map<string, number>): {readonly binding?: ProjectResourceBinding, readonly problems: string[]} {
    const label = (key?: string) => key === undefined ? `"resources[${index}]"` : `"resources[${index}].${key}"`;
    if (!isManifestObject(value)) return {problems: [`${label()} must be an object {"type", "path"}, got ${JSON.stringify(value)}`]};
    const problems: string[] = [];
    const type = trimmedNonEmpty(value.type);
    const boundAt = type === undefined ? undefined : boundTypes.get(type);
    if (type === undefined) problems.push(`${label("type")} must name a registered resource type, got ${JSON.stringify(value.type)}`);
    else if (boundAt !== undefined) problems.push(`${label("type")} ${JSON.stringify(type)} is already bound by "resources[${boundAt}]"`);
    else boundTypes.set(type, index);
    const path = resourcePathOf(value.path, label("path"));
    if (path.problem !== undefined) problems.push(path.problem);
    if (type === undefined || path.path === undefined || problems.length > 0) return {problems};
    return {binding: {type, path: path.path}, problems};
}

function resourcesProblems(value: unknown): {readonly resources?: readonly ProjectResourceBinding[], readonly problems: string[]} {
    if (value === undefined) return {problems: []};
    if (!Array.isArray(value)) return {problems: [`"resources" must be an array of {"type", "path"} objects when present, got ${JSON.stringify(value)}`]};
    const boundTypes = new Map<string, number>();
    const checked = value.map((entry, index) => resourceBindingProblems(entry, index, boundTypes));
    const problems = checked.flatMap(entry => entry.problems);
    if (problems.length > 0) return {problems};
    return {resources: checked.map(entry => entry.binding!), problems};
}

function typeNameListProblems(label: string, value: unknown): {readonly names?: readonly string[], readonly problems: string[]} {
    if (!Array.isArray(value)) return {problems: [`"${label}" must be an array of type names, got ${JSON.stringify(value)}`]};
    const names = value.map(trimmedNonEmpty);
    const problems = value.flatMap((name, index) => names[index] === undefined ? [`"${label}[${index}]" must be a non-empty type name, got ${JSON.stringify(name)}`] : []);
    return problems.length > 0 ? {problems} : {names: names as string[], problems};
}

function listMemberProblems(key: string, member: string, value: unknown): {readonly names?: readonly string[], readonly problems: string[]} {
    if (value === undefined) return {names: [], problems: []};
    return typeNameListProblems(`${key}.${member}`, value);
}

function keepListProblems(value: unknown): {readonly keep?: readonly string[], readonly problems: string[]} {
    if (value === undefined) return {problems: []};
    const checked = typeNameListProblems(KEEP_MANIFEST_KEY, value);
    return {keep: checked.names, problems: checked.problems};
}

function schemaListProblems(value: unknown): {readonly settings?: GeneratedListSettings, readonly problems: string[]} {
    if (value === undefined) return {problems: []};
    if (!isManifestObject(value)) return {problems: [`"${SCHEMAS_MANIFEST_KEY}" must be an object {"${EXCLUDE_LIST_KEY}": [type names]} when present, got ${JSON.stringify(value)}`]};
    const exclude = listMemberProblems(SCHEMAS_MANIFEST_KEY, EXCLUDE_LIST_KEY, value[EXCLUDE_LIST_KEY]);
    const includeProblems = value[INCLUDE_LIST_KEY] === undefined ? [] : [
        `"${SCHEMAS_MANIFEST_KEY}.${INCLUDE_LIST_KEY}" is not a setting: the schema list already holds every type the project reaches, and "${KEEP_MANIFEST_KEY}" holds types only named at runtime`,
    ];
    const problems = [...includeProblems, ...exclude.problems];
    return problems.length > 0 ? {problems} : {settings: {exclude: exclude.names!}, problems};
}

function systemListProblems(value: unknown): {readonly settings?: SystemListSettings, readonly problems: string[]} {
    if (value === undefined) return {problems: []};
    if (!isManifestObject(value)) {
        return {problems: [`"${SYSTEMS_MANIFEST_KEY}" must be an object {"${INCLUDE_LIST_KEY}": [type names], "${EXCLUDE_LIST_KEY}": [type names]} when present, got ${JSON.stringify(value)}`]};
    }
    const include = listMemberProblems(SYSTEMS_MANIFEST_KEY, INCLUDE_LIST_KEY, value[INCLUDE_LIST_KEY]);
    const exclude = listMemberProblems(SYSTEMS_MANIFEST_KEY, EXCLUDE_LIST_KEY, value[EXCLUDE_LIST_KEY]);
    const problems = [...include.problems, ...exclude.problems];
    return problems.length > 0 ? {problems} : {settings: {include: include.names!, exclude: exclude.names!}, problems};
}

function keepScreenOnProblems(value: unknown): {readonly keepScreenOn?: boolean, readonly problems: string[]} {
    if (value === undefined) return {problems: []};
    if (typeof value !== "boolean") return {problems: [`"${KEEP_SCREEN_ON_MANIFEST_KEY}" must be true or false when present, got ${JSON.stringify(value)}`]};
    return {keepScreenOn: value, problems: []};
}

function orientationProblems(value: unknown): {readonly orientation?: GameOrientation, readonly problems: string[]} {
    if (value === undefined) return {problems: []};
    if (!isGameOrientation(value)) return {problems: [`"${ORIENTATION_MANIFEST_KEY}" must be one of ${GAME_ORIENTATIONS.join(", ")} when present, got ${JSON.stringify(value)}`]};
    return {orientation: value, problems: []};
}

export function projectNameProblem(name: unknown): string | undefined {
    if (name === undefined) return `"name" is missing: give the project a name`;
    if (typeof name !== "string" || name.trim().length === 0) return `"name" must be a non-empty string, got ${JSON.stringify(name)}`;
    const characters = characterCount(name.trim());
    if (characters > MAX_PROJECT_NAME_CHARACTERS) return `"name" has ${characters} characters; a project's name has at most ${MAX_PROJECT_NAME_CHARACTERS}`;
    if (holdsUnshowableCharacters(name.trim())) return `"name" holds a line break or another character that cannot be shown in a name`;
    return undefined;
}

function refused(problems: readonly string[]): ProjectManifestValidation {
    return {ok: false, problems: problems.map(problem => oneLineText(problem, MAX_PROBLEM_CHARACTERS))};
}

export function validateProjectManifest(text: string | undefined, entryExists?: (path: string) => boolean): ProjectManifestValidation {
    if (text === undefined) return {ok: false, problems: [`${PROJECT_MANIFEST_FILE} is missing: this folder is not a JsEngine project`]};
    let parsed: unknown;
    try {
        parsed = JSON.parse(text);
    } catch (error) {
        return refused([`${PROJECT_MANIFEST_FILE} is not valid JSON: ${error instanceof Error ? error.message : String(error)}`]);
    }
    if (!isManifestObject(parsed)) return refused([`${PROJECT_MANIFEST_FILE} must hold a JSON object, got ${JSON.stringify(parsed)}`]);
    const problems: string[] = [];
    const name = parsed.name;
    const nameProblem = projectNameProblem(name);
    if (nameProblem !== undefined) problems.push(nameProblem);
    const entry = entryProblems(parsed.entry, entryExists);
    const startScene = startSceneProblems(parsed.startScene);
    const resources = resourcesProblems(parsed.resources);
    const schemas = schemaListProblems(parsed[SCHEMAS_MANIFEST_KEY]);
    const systems = systemListProblems(parsed[SYSTEMS_MANIFEST_KEY]);
    const keep = keepListProblems(parsed[KEEP_MANIFEST_KEY]);
    const targets = targetsProblems(parsed[TARGETS_MANIFEST_KEY]);
    const uiFont = uiFontProblems(parsed[UI_FONT_MANIFEST_KEY]);
    const splash = splashProblems(parsed[SPLASH_MANIFEST_KEY], entryExists);
    const editorExtensions = editorExtensionsProblems(parsed.editorExtensions, entryExists);
    const projects = hostedProjectsProblems(parsed[PROJECTS_MANIFEST_KEY], PROJECT_MANIFEST_FILE, entryExists);
    const keepScreenOn = keepScreenOnProblems(parsed[KEEP_SCREEN_ON_MANIFEST_KEY]);
    const orientation = orientationProblems(parsed[ORIENTATION_MANIFEST_KEY]);
    problems.push(...orientation.problems, ...keepScreenOn.problems, ...entry.problems, ...startScene.problems, ...resources.problems, ...schemas.problems, ...systems.problems, ...keep.problems, ...targets.problems, ...uiFont.problems, ...splash.problems, ...editorExtensions.problems, ...projects.problems);
    if (problems.length > 0) return refused(problems);
    const manifest: ProjectManifest = {
        name: (name as string).trim(),
        ...(entry.entry === undefined ? {} : {entry: entry.entry}),
        ...(startScene.startScene === undefined ? {} : {startScene: startScene.startScene}),
        ...(resources.resources === undefined ? {} : {resources: resources.resources}),
        ...(schemas.settings === undefined ? {} : {schemas: schemas.settings}),
        ...(systems.settings === undefined ? {} : {systems: systems.settings}),
        ...(keep.keep === undefined ? {} : {keep: keep.keep}),
        ...(targets.targets === undefined ? {} : {targets: targets.targets}),
        ...(uiFont.uiFont === undefined ? {} : {uiFont: uiFont.uiFont}),
        ...(splash.splash === undefined ? {} : {splash: splash.splash}),
        ...(editorExtensions.editorExtensions === undefined ? {} : {editorExtensions: editorExtensions.editorExtensions}),
        ...(projects.projects === undefined ? {} : {projects: projects.projects}),
        ...(keepScreenOn.keepScreenOn === undefined ? {} : {keepScreenOn: keepScreenOn.keepScreenOn}),
        ...(orientation.orientation === undefined ? {} : {orientation: orientation.orientation}),
    };
    return {ok: true, manifest};
}
