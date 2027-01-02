import {mkdirSync, readdirSync, statSync, writeFileSync} from "fs";
import {basename, dirname, join, resolve} from "path";
import type {NewProjectTemplate} from "../../editor/project/newProjectTemplates";
import {PROJECT_MANIFEST_FILE, projectNameProblem} from "../../engine/project/projectManifest";
import {CliError, usageError} from "../cliArguments";
import {starterProjectFiles} from "./starterProjectFiles";
import type {StarterFile} from "./starterProjectFiles";

export interface NewProject {
    readonly folder: string;
    readonly name: string;
    readonly template: NewProjectTemplate;
}

const RECURSIVE = {recursive: true} as const;
const EXCLUSIVE_WRITE = {flag: "wx"} as const;
const LISTED_ENTRIES = 3;
const PATH_SEPARATOR = "/";

export function defaultProjectName(folder: string): string {
    return basename(resolve(folder));
}

function entriesOf(folder: string, shownFolder: string): readonly string[] | undefined {
    let info;
    try {
        info = statSync(folder);
    } catch {
        return undefined;
    }
    if (!info.isDirectory()) throw new CliError(`${shownFolder} is a file, not a folder; give a folder path for the new project`);
    return readdirSync(folder).sort();
}

function heldEntriesText(entries: readonly string[]): string {
    const listed = entries.slice(0, LISTED_ENTRIES).join(", ");
    const more = entries.length - LISTED_ENTRIES;
    return more > 0 ? `${listed} and ${more} more` : listed;
}

function requireEmptyFolder(folder: string, shownFolder: string): void {
    const entries = entriesOf(folder, shownFolder);
    if (entries === undefined || entries.length === 0) return;
    const fix = entries.includes(PROJECT_MANIFEST_FILE) ? "it is already a project, so open it instead" : "pick an empty folder or a new folder name";
    throw new CliError(`${shownFolder} is not empty (it holds ${heldEntriesText(entries)}); a new project needs an empty folder: ${fix}`);
}

export function requireProjectName(name: string): string {
    const nameProblem = projectNameProblem(name);
    if (nameProblem !== undefined && name.trim().length > 0) throw usageError(`the project cannot have this name: ${nameProblem}`);
    if (nameProblem !== undefined) throw usageError(`the project needs a name: ${PROJECT_MANIFEST_FILE} must have a non-empty "name"; give one with --name`);
    return name.trim();
}

function writeStarterFile(folder: string, file: StarterFile): string {
    const target = join(folder, ...file.path.split(PATH_SEPARATOR));
    mkdirSync(dirname(target), RECURSIVE);
    writeFileSync(target, file.contents, EXCLUSIVE_WRITE);
    return file.path;
}

export function writeNewProject(project: NewProject): readonly string[] {
    const folder = resolve(project.folder);
    const name = requireProjectName(project.name);
    requireEmptyFolder(folder, project.folder);
    mkdirSync(folder, RECURSIVE);
    return starterProjectFiles(name, project.template).map(file => writeStarterFile(folder, file));
}
