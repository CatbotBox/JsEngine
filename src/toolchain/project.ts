import {join, relative, resolve} from "path";
import {PROJECT_MANIFEST_FILE, validateProjectManifest} from "../engine/project/projectManifest";
import type {ProjectManifest} from "../engine/project/projectManifest";
import {declaredTargets, PROJECT_TARGETS, SERVER_PORT_KEY, SERVER_TARGET, serverTargetOf, targetRenderDefaults, TARGETS_MANIFEST_KEY} from "../engine/project/projectTargets";
import type {ProjectTarget, ProjectTargets, ServerTargetSettings, TargetRenderDefaults} from "../engine/project/projectTargets";
import {CliError, usageError} from "./cliArguments";
import {DISK_FILE_SYSTEM} from "./files/diskFileSystem";
import type {ToolchainFileSystem} from "./files/toolchainFileSystem";
import {slashed} from "./repoPaths";

const CURRENT_FOLDER = ".";
const FOLDER_SEPARATOR = "/";
const NO_HOSTED_PROJECTS: readonly string[] = [];

export function displayPath(path: string): string {
    const fromHere = slashed(relative(process.cwd(), path));
    return fromHere.length === 0 ? CURRENT_FOLDER : fromHere;
}

export function hasProjectManifest(folder: string, fileSystem: ToolchainFileSystem = DISK_FILE_SYSTEM): boolean {
    return fileSystem.exists(join(folder, PROJECT_MANIFEST_FILE));
}

export function projectBelow(folder: string, file: string): string | undefined {
    const names = slashed(relative(folder, file)).split(FOLDER_SEPARATOR).slice(0, -1);
    const folders = names.map((_, index) => names.slice(0, index + 1).join(FOLDER_SEPARATOR));
    return folders.find(path => hasProjectManifest(join(folder, path)));
}

export function projectFolderOf(projectOption: string | undefined): string {
    const folder = resolve(projectOption ?? CURRENT_FOLDER);
    if (hasProjectManifest(folder)) return folder;
    const fix = projectOption === undefined ? "pass --project <folder> naming a JsEngine project" : "point --project at a folder that holds one";
    throw usageError(`${displayPath(folder)} has no ${PROJECT_MANIFEST_FILE}; ${fix}`);
}

export function readProjectManifest(folder: string, fileSystem: ToolchainFileSystem = DISK_FILE_SYSTEM): ProjectManifest {
    const validation = validateProjectManifest(fileSystem.readText(join(folder, PROJECT_MANIFEST_FILE)), path => fileSystem.exists(join(folder, path)));
    if (validation.ok) return validation.manifest;
    throw new CliError(`${displayPath(join(folder, PROJECT_MANIFEST_FILE))} has problems; fix them and try again`, validation.problems);
}

export function hostedProjectPathsOf(folder: string): readonly string[] {
    return readProjectManifest(folder).projects ?? NO_HOSTED_PROJECTS;
}

export function declaredTargetDefaults(folder: string, target: ProjectTarget): TargetRenderDefaults {
    const manifest = readProjectManifest(folder);
    const declared = declaredTargets(manifest.targets);
    if (declared.includes(target)) return targetRenderDefaults(manifest.targets, target);
    throw usageError(`${displayPath(join(folder, PROJECT_MANIFEST_FILE))} does not list the ${target} target under "${TARGETS_MANIFEST_KEY}" (it lists ${declared.join(", ")}); add "${target}": {} there, or pick one of those`);
}

function serverTargetFix(targets: ProjectTargets | undefined): string {
    if (targets !== undefined) return `add "${SERVER_TARGET}": {} under "${TARGETS_MANIFEST_KEY}" (optionally with a "${SERVER_PORT_KEY}")`;
    const everyTarget = [...PROJECT_TARGETS, SERVER_TARGET].map(target => `"${target}": {}`).join(", ");
    return `add "${TARGETS_MANIFEST_KEY}": {${everyTarget}} (listing "${TARGETS_MANIFEST_KEY}" declares only the targets it names)`;
}

export function declaredServerTarget(folder: string): ServerTargetSettings {
    const targets = readProjectManifest(folder).targets;
    const server = serverTargetOf(targets);
    if (server !== undefined) return server;
    throw usageError(`${displayPath(join(folder, PROJECT_MANIFEST_FILE))} does not declare the ${SERVER_TARGET} target; ${serverTargetFix(targets)}, then run it again`);
}
