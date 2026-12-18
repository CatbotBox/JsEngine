import type {ProjectEntry} from "../project/projectFileSystem";
import {findFolder, normalizeProjectPath, projectFileKind, projectItemsOf, ROOT_FOLDER_PATH, shownProjectEntries} from "./projectFiles";
import type {ProjectFolder, ProjectItemRef} from "./projectFiles";
import {isProjectSearchActive, projectSearchResults} from "./projectSearch";

const PATH_SEPARATOR = "/";

export const EMPTY_FOLDER_TEXT = "This folder is empty. Drag an entity here to make a prefab.";
export const NO_SEARCH_RESULTS_TEXT = "No files match the search.";
export const SEARCH_RESULTS_TEXT = "Search results";

export const PROJECT_ITEM_BADGES: Readonly<Record<ProjectItemRef["kind"], string>> = {
    folder: "DIR",
    scene: "SCN",
    prefab: "PFB",
    dataAsset: "DATA",
    mesh: "OBJ",
    image: "IMG",
    pattern: "PAT",
    spriteAnimation: "ANIM",
    textAnimation: "TANM",
    audio: "SND",
    curve: "CRV",
    blueprint: "BLPR",
    code: "CODE",
    other: "FILE",
};

export interface ProjectCrumb {
    readonly label: string;
    readonly folder: string;
}

export interface ProjectListingSource {
    readonly entries: readonly ProjectEntry[];
    readonly root: ProjectFolder;
    readonly folder: string;
    readonly search: string;
}

export function shownProjectItems(source: ProjectListingSource): ProjectItemRef[] {
    if (isProjectSearchActive(source.search)) return projectSearchResults(projectItemsOf(shownProjectEntries(source.entries)), source.search);
    const folder = findFolder(source.root, source.folder) ?? source.root;
    return [
        ...folder.folders.map((child): ProjectItemRef => ({path: child.path, kind: "folder"})),
        ...folder.files.map((entry): ProjectItemRef => ({path: normalizeProjectPath(entry.path), kind: projectFileKind(entry.path)})),
    ];
}

export function projectFileEntry(entries: readonly ProjectEntry[], path: string): ProjectEntry | undefined {
    const normalized = normalizeProjectPath(path);
    return entries.find(entry => entry.kind === "file" && normalizeProjectPath(entry.path) === normalized);
}

export function projectCrumbs(rootLabel: string, folder: string): ProjectCrumb[] {
    const parts = folder === ROOT_FOLDER_PATH ? [] : folder.split(PATH_SEPARATOR);
    return [{label: rootLabel, folder: ROOT_FOLDER_PATH}, ...parts.map((part, index) => ({label: part, folder: parts.slice(0, index + 1).join(PATH_SEPARATOR)}))];
}
