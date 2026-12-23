import type {ProjectEntry} from "../project/projectFileSystem";
import {findFolder, normalizeProjectPath, projectFileKind, projectItemsOf, ROOT_FOLDER_PATH, shownProjectEntries} from "./projectFiles";
import type {ProjectFolder, ProjectItemRef} from "./projectFiles";
import {isProjectSearchActive, projectSearchResults} from "./projectSearch";

const PATH_SEPARATOR = "/";

export const EMPTY_FOLDER_TEXT = "This folder is empty. Drag an entity here to make a prefab.";
export const NO_SEARCH_RESULTS_TEXT = "No files match the search.";
export const SEARCH_RESULTS_TEXT = "Search results";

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

export function projectCrumbs(rootLabel: string, folder: string): string[] {
    return folder === ROOT_FOLDER_PATH ? [rootLabel] : [rootLabel, ...folder.split(PATH_SEPARATOR)];
}
