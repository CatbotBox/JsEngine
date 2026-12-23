import {joinProjectPath, projectRelativePath} from "./projectPaths";

export const PROJECTS_MANIFEST_KEY = "projects";

const FOLDER_SEPARATOR = "/";

interface CheckedHostedProjects {
    readonly projects?: readonly string[];
    readonly problems: string[];
}

function hostedProjectProblems(value: unknown, index: number, manifestFile: string, fileExists: ((path: string) => boolean) | undefined): {readonly path?: string, readonly problem?: string} {
    const label = `"${PROJECTS_MANIFEST_KEY}[${index}]"`;
    if (typeof value !== "string" || value.trim().length === 0) return {problem: `${label} must be a non-empty folder path, got ${JSON.stringify(value)}`};
    const path = projectRelativePath(value.trim());
    if (path === undefined) return {problem: `${label} ${JSON.stringify(value)} must be a relative path to a folder below the project folder`};
    if (fileExists !== undefined && !fileExists(path)) return {problem: `${label} names ${path}, which does not exist in the project folder`};
    if (fileExists !== undefined && !fileExists(joinProjectPath(path, manifestFile))) return {problem: `${label} names ${path}, which has no ${manifestFile}`};
    return {path};
}

function overlapProblems(paths: readonly (string | undefined)[]): string[] {
    return paths.flatMap((path, index) => {
        if (path === undefined) return [];
        const label = `"${PROJECTS_MANIFEST_KEY}[${index}]" ${JSON.stringify(path)}`;
        const first = paths.indexOf(path);
        if (first !== index) return [`${label} is already listed by "${PROJECTS_MANIFEST_KEY}[${first}]"`];
        const outer = paths.findIndex(other => other !== undefined && path.startsWith(other + FOLDER_SEPARATOR));
        return outer < 0 ? [] : [`${label} is inside "${PROJECTS_MANIFEST_KEY}[${outer}]"; list projects that are not inside each other`];
    });
}

export function hostedProjectsProblems(value: unknown, manifestFile: string, fileExists: ((path: string) => boolean) | undefined): CheckedHostedProjects {
    if (value === undefined) return {problems: []};
    if (!Array.isArray(value)) return {problems: [`"${PROJECTS_MANIFEST_KEY}" must be an array of project folders below this one when present, got ${JSON.stringify(value)}`]};
    const checked = value.map((entry, index) => hostedProjectProblems(entry, index, manifestFile, fileExists));
    const paths = checked.map(entry => entry.path);
    const problems = [...checked.flatMap(entry => entry.problem ?? []), ...overlapProblems(paths)];
    return problems.length > 0 ? {problems} : {projects: paths as string[], problems};
}
