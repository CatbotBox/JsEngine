import {homedir} from "os";
import {join, resolve} from "path";
import {DEFAULT_NEW_PROJECT_TEMPLATE, isNewProjectTemplate, NEW_PROJECT_TEMPLATES} from "../project/newProjectTemplates";
import type {NewProjectTemplate} from "../project/newProjectTemplates";
import {EXIT_SUCCESS, linesOf} from "./projectToolchain";
import type {ToolchainRunner} from "./projectToolchain";

export interface NewProjectRun {
    readonly repoRoot: string;
    readonly bunPath: string;
    readonly folder: string;
    readonly name: string;
    readonly template: NewProjectTemplate;
}

const NEW_COMMAND = "new";
const NAME_ARGUMENT = "--name";
const TEMPLATE_ARGUMENT = "--template";
const TOOLCHAIN_ERROR_PREFIX = "jsengine: ";
const HOME_FOLDER = "~";
const HOME_PREFIXES: readonly string[] = ["~/", "~\\"];

export function expandedFolderPath(base: string, path: string): string {
    const trimmed = path.trim();
    if (trimmed === HOME_FOLDER) return homedir();
    const homePrefix = HOME_PREFIXES.find(prefix => trimmed.startsWith(prefix));
    return homePrefix === undefined ? resolve(base, trimmed) : join(homedir(), trimmed.slice(homePrefix.length));
}

export function requestedTemplateOrProblem(value: unknown): NewProjectTemplate | {readonly problem: string} {
    if (value === undefined) return DEFAULT_NEW_PROJECT_TEMPLATE;
    if (isNewProjectTemplate(value)) return value;
    return {problem: `"template" must be one of ${NEW_PROJECT_TEMPLATES.join(", ")}; got ${JSON.stringify(value)}`};
}

function withoutToolchainPrefix(line: string): string {
    return line.startsWith(TOOLCHAIN_ERROR_PREFIX) ? line.slice(TOOLCHAIN_ERROR_PREFIX.length) : line;
}

export async function newProjectProblems(run: NewProjectRun, runToolchain: ToolchainRunner): Promise<readonly string[]> {
    const args = [NEW_COMMAND, run.folder, NAME_ARGUMENT, run.name, TEMPLATE_ARGUMENT, run.template];
    const output = await runToolchain(run.repoRoot, run.bunPath, args);
    if (output.exitCode === EXIT_SUCCESS) return [];
    const lines = linesOf(output.stderr).map(withoutToolchainPrefix);
    return lines.length > 0 ? lines : [`jsengine ${NEW_COMMAND} exited with ${output.exitCode}`];
}
