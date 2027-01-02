import {MAX_PROJECT_NAME_CHARACTERS, PROJECT_MANIFEST_FILE, projectNameProblem} from "../../engine/project/projectManifest";
import type {NewProjectTemplate} from "../project/newProjectTemplates";
import type {RecentProject} from "./recentProjects";

export interface NewProjectRequest {
    readonly name: string;
    readonly parentFolder: string;
    readonly template: NewProjectTemplate;
}

export const NEW_PROJECT_TITLE = "New project";
export const NEW_PROJECT_BUTTON_TEXT = "New Project…";
export const NEW_PROJECT_NAME_LABEL = "Name";
export const NEW_PROJECT_PARENT_LABEL = "Make it in";
export const NEW_PROJECT_TEMPLATE_LABEL = "Template";
export const CREATE_PROJECT_TEXT = "Create";
export const DEFAULT_NEW_PROJECT_NAME = "My Game";
export const HOME_FOLDER = "~";
export const PARENT_FOLDER_NOTE = "A folder path, absolute, relative to the repo root, or under ~ (your home folder). The project gets a new folder inside it.";
export const NEW_PROJECT_NAME_NEEDED = `Type a name for the project first: ${PROJECT_MANIFEST_FILE} needs a non-empty "name", and the folder is named after it`;
export const PARENT_FOLDER_NEEDED = "Type the folder to make the project in first, e.g. ~ for your home folder";
export const NO_PROJECT_CREATION = "This editor cannot make projects: it has no project server to write the files. Start it with jsengine edit, or run jsengine new <folder> in a terminal and open that folder";

const FOLDER_NAME_UNSAFE = /[^\p{L}\p{Nd}]+/gu;
const FOLDER_NAME_SEPARATOR = "-";
const FOLDER_NAME_EDGES = /^-+|-+$/g;
const MAX_FOLDER_NAME_SOURCE = MAX_PROJECT_NAME_CHARACTERS * 2;
const DEFAULT_FOLDER_NAME = "new-project";
const TRAILING_SEPARATORS = /[\\/]+$/;
const LAST_SEPARATOR = /[\\/][^\\/]*$/;
const URL_SCHEME = "://";
const SEPARATOR = "/";

export function newProjectFolderName(name: string): string {
    const folder = [...name.trim().slice(0, MAX_FOLDER_NAME_SOURCE)].slice(0, MAX_PROJECT_NAME_CHARACTERS).join("").toLowerCase().replace(FOLDER_NAME_UNSAFE, FOLDER_NAME_SEPARATOR).replace(FOLDER_NAME_EDGES, "");
    return folder.length > 0 ? folder : DEFAULT_FOLDER_NAME;
}

export function newProjectFolderPath(request: Pick<NewProjectRequest, "name" | "parentFolder">): string {
    return `${request.parentFolder.trim().replace(TRAILING_SEPARATORS, "")}${SEPARATOR}${newProjectFolderName(request.name)}`;
}

export function newProjectPreview(request: Pick<NewProjectRequest, "name" | "parentFolder">): string {
    return request.parentFolder.trim().length === 0 ? PARENT_FOLDER_NEEDED : `Creates ${newProjectFolderPath(request)}`;
}

function parentOf(path: string): string | undefined {
    if (path.includes(URL_SCHEME)) return undefined;
    const parent = path.replace(TRAILING_SEPARATORS, "").replace(LAST_SEPARATOR, "");
    return parent.length > 0 && parent !== path ? parent : undefined;
}

export function defaultNewProjectParent(recent: readonly RecentProject[]): string {
    for (const project of recent) {
        const parent = parentOf(project.path);
        if (parent !== undefined) return parent;
    }
    return HOME_FOLDER;
}

export function typedNameProblem(name: string, problemWithoutName: string): string | undefined {
    return name.trim().length === 0 ? problemWithoutName : projectNameProblem(name);
}

export function newProjectRequestProblem(request: NewProjectRequest): string | undefined {
    const nameProblem = typedNameProblem(request.name, NEW_PROJECT_NAME_NEEDED);
    if (nameProblem !== undefined) return nameProblem;
    if (request.parentFolder.trim().length === 0) return PARENT_FOLDER_NEEDED;
    return undefined;
}
