import {basename, resolve} from "path";
import {GENERATED_FOLDER} from "../engine/project/projectPaths";
import type {RenderBackendKind} from "../engine/rendering/renderBackend";

export {GENERATED_FOLDER};

export const ENGINE_IMPORT_PREFIX = "@jsengine/";
export const GENERATED_SCHEMAS_FILE = `${GENERATED_FOLDER}/schemas.ts`;
export const GENERATED_SCHEMAS_EXPORT = "generatedSchemas";
export const GENERATED_SYSTEMS_FILE = `${GENERATED_FOLDER}/systems.ts`;
export const GENERATED_SYSTEMS_EXPORT = "generatedSystems";
export const GENERATED_PROJECT_SYSTEMS_EXPORT = "generatedProjectSystems";
export const GENERATED_GAME_FILE = `${GENERATED_FOLDER}/game.ts`;
export const GENERATED_INPUT_ACTIONS_FILE = `${GENERATED_FOLDER}/inputActions.ts`;
export const GENERATED_RESOURCES_FILE = `${GENERATED_FOLDER}/resources.ts`;
export const GENERATED_BLUEPRINTS_FOLDER = `${GENERATED_FOLDER}/blueprints`;
export const DEFAULT_ENTRY_FILE = GENERATED_GAME_FILE;
export const START_PROJECT_EXPORT = "startProject";
export const TERMINAL_MAIN_FILE = `${GENERATED_FOLDER}/main.terminal.ts`;
export const SERVER_MAIN_FILE = `${GENERATED_FOLDER}/main.server.ts`;
export const HOSTED_SERVER_MAIN_FILE = `${GENERATED_FOLDER}/main.hosted-server.ts`;
export const WEB_PAGE_BOOTSTRAP_FILE = `${GENERATED_FOLDER}/main.web.ts`;
export const EDITOR_WORKER_MAIN_PREFIX = "main.editor-";
export const BACKEND_FOLDER = "backend";
export const WEB_BUNDLE_EXTENSION = ".js";
export const WEB_PROJECT_DIRECTORY = ".";
export const PROJECT_WEB_PAGE_FILE = "web/index.html";

const GENERATED_EXPORT_PREFIX = "generated";
const SYSTEMS_EXPORT_SUFFIX = "Systems";
const SCHEMAS_EXPORT_SUFFIX = "Schemas";
const PASSES_EXPORT_SUFFIX = "Passes";
const HOSTED_PROJECTS_EXPORT_SUFFIX = "HostedProjects";
const HOSTED_PROJECTS_NAME = "projects";
const WORKER_BUNDLE_SUFFIX = ".worker";
const SLUG_UNSAFE_CHARACTERS = /[^a-z0-9]+/g;
const SLUG_SEPARATOR = "-";
const SLUG_EDGE_SEPARATORS = /^-+|-+$/g;
const DEFAULT_SLUG = "game";

export function generatedBackendSystemsFile(kind: RenderBackendKind): string {
    return `${GENERATED_FOLDER}/systems.${kind}.ts`;
}

function generatedBackendExport(kind: RenderBackendKind, suffix: string): string {
    return `${GENERATED_EXPORT_PREFIX}${kind.charAt(0).toUpperCase()}${kind.slice(1)}${suffix}`;
}

export function generatedBackendSystemsExport(kind: RenderBackendKind): string {
    return generatedBackendExport(kind, SYSTEMS_EXPORT_SUFFIX);
}

export function generatedBackendPassesExport(kind: RenderBackendKind): string {
    return generatedBackendExport(kind, PASSES_EXPORT_SUFFIX);
}

export function generatedBackendSchemasFile(kind: RenderBackendKind): string {
    return `${GENERATED_FOLDER}/schemas.${kind}.ts`;
}

export function generatedBackendSchemasExport(kind: RenderBackendKind): string {
    return generatedBackendExport(kind, SCHEMAS_EXPORT_SUFFIX);
}

export const GENERATED_HOSTED_PROJECTS_FOLDER = `${GENERATED_FOLDER}/${HOSTED_PROJECTS_NAME}`;

export function generatedHostedProjectsFile(kind: RenderBackendKind): string {
    return `${GENERATED_FOLDER}/${HOSTED_PROJECTS_NAME}.${kind}.ts`;
}

export function generatedHostedProjectsExport(kind: RenderBackendKind): string {
    return generatedBackendExport(kind, HOSTED_PROJECTS_EXPORT_SUFFIX);
}

export function generatedHostedProjectFile(projectPath: string, kind: RenderBackendKind): string {
    return `${GENERATED_HOSTED_PROJECTS_FOLDER}/${slugOf(projectPath)}.${kind}.ts`;
}

export function webPageMainFile(kind: RenderBackendKind): string {
    return `${GENERATED_FOLDER}/main.web-${kind}.ts`;
}

export function webWorkerMainFile(kind: RenderBackendKind): string {
    return `${GENERATED_FOLDER}/main.web-${kind}.worker.ts`;
}

export function editorWorkerMainFile(kind: RenderBackendKind): string {
    return `${GENERATED_FOLDER}/${EDITOR_WORKER_MAIN_PREFIX}${kind}.worker.ts`;
}

export function slugOf(text: string): string {
    return text.toLowerCase().replace(SLUG_UNSAFE_CHARACTERS, SLUG_SEPARATOR).replace(SLUG_EDGE_SEPARATORS, "");
}

export function projectSlug(projectFolder: string): string {
    const slug = slugOf(basename(resolve(projectFolder)));
    return slug.length > 0 ? slug : DEFAULT_SLUG;
}

export function webPageBootstrapBundle(slug: string): string {
    return slug;
}

export function webPageBundle(slug: string, kind: RenderBackendKind): string {
    return `${slug}-${kind}`;
}

export function webWorkerBundle(slug: string, kind: RenderBackendKind): string {
    return `${webPageBundle(slug, kind)}${WORKER_BUNDLE_SUFFIX}`;
}

export function webBundleFile(bundle: string): string {
    return bundle + WEB_BUNDLE_EXTENSION;
}
