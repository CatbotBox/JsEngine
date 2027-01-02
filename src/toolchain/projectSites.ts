import {existsSync} from "fs";
import {join, resolve} from "path";
import type {RenderBackendKind} from "../engine/rendering/renderBackend";
import {PROJECT_QUERY_PARAMETER} from "../editor/project/projectServerApi";
import {BACKEND_QUERY_PARAMETER, PIXEL_SCALE_QUERY_PARAMETER} from "../hosts/web/pageQueryParameters";
import {CliError} from "./cliArguments";
import {projectSlug} from "./projectLayout";
import {REPO_ROOT, repoRelative} from "./repoPaths";

const PROJECT_PATH_SEPARATOR = "/";
const SAMPLE_PROJECT_PATHS: readonly string[] = ["demo/2d", "demo/3d", "demo/swarm"];
const GALLERY_PROJECT_PATHS: readonly string[] = ["demo/widgets", "demo/audio", "demo/marble", "demo/shopkeeper", "demo/tanks", "demo/underworks"];
const WEB_SITE_GALLERY_PROJECT_PATHS: readonly string[] = ["demo/tanks", "demo/marble", "demo/shopkeeper"];
const EDITOR_APP_PROJECT_PATH = "src/editor/app";
const DOCUMENTATION_PROJECT_PATH = "docs";
const SITE_FOLDER_SEPARATOR = "/";

export function sampleProjectPaths(): string[] {
    return [...SAMPLE_PROJECT_PATHS];
}

export function separatelyBuiltProjectPaths(): string[] {
    return [...GALLERY_PROJECT_PATHS, EDITOR_APP_PROJECT_PATH];
}

export function checkedProjectPaths(): string[] {
    return [...sampleProjectPaths(), ...separatelyBuiltProjectPaths()];
}

function repoFolderOf(path: string): string {
    return join(REPO_ROOT, ...path.split(PROJECT_PATH_SEPARATOR));
}

export function editorAppFolder(): string {
    return repoFolderOf(EDITOR_APP_PROJECT_PATH);
}

export function checkedProjectFolders(): string[] {
    return [...checkedProjectPaths(), DOCUMENTATION_PROJECT_PATH].map(repoFolderOf);
}

export function webSiteProjectFolders(): string[] {
    return [...sampleProjectPaths(), ...WEB_SITE_GALLERY_PROJECT_PATHS].map(repoFolderOf);
}

export function siteProjectFolders(project: string | undefined): string[] {
    return project === undefined ? webSiteProjectFolders() : [resolve(project)];
}

function projectSiteFolder(projectFolder: string): string {
    return projectSlug(projectFolder) + SITE_FOLDER_SEPARATOR;
}

export function builtProjectSite(dist: string, projectFolder: string): string {
    const site = join(dist, projectSlug(projectFolder));
    if (!existsSync(site)) throw new CliError(`${repoRelative(site)} does not exist; build the project first (drop --no-build)`);
    return site;
}

export function projectPagePath(projectFolder: string, backend: RenderBackendKind, pixelScale?: number): string {
    const scale = pixelScale === undefined ? "" : `&${PIXEL_SCALE_QUERY_PARAMETER}=${pixelScale}`;
    return `${projectSiteFolder(projectFolder)}?${BACKEND_QUERY_PARAMETER}=${backend}${scale}`;
}

export function withQueryParameter(sitePath: string, name: string, valueOrNone: string | undefined): string {
    if (valueOrNone === undefined) return sitePath;
    const separator = sitePath.includes("?") ? "&" : "?";
    return `${sitePath}${separator}${name}=${encodeURIComponent(valueOrNone)}`;
}

export function withProjectQuery(sitePath: string, projectPath: string | undefined): string {
    return withQueryParameter(sitePath, PROJECT_QUERY_PARAMETER, projectPath);
}
