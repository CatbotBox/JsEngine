import {join} from "path";
import * as ts from "typescript";
import {DISK_FILE_SYSTEM} from "../files/diskFileSystem";
import type {MemoryFileSystem} from "../files/memoryFileSystem";
import {compilerHostOf} from "../generate/compilerHost";
import {projectCompilerOptions} from "../generate/projectSources";
import {FEATURE_CONSTANTS_DECLARATION} from "../compilerSettings";
import {ENGINE_PACKAGES} from "../enginePackages";
import {PACKAGE_MANIFEST_FILE} from "../packageManifests";
import {REPO_ROOT, repoRelative} from "../repoPaths";
import {browserEntryPoints, entryPointBarrel} from "./browserEntryPoints";

export interface EngineSources {
    readonly files: Readonly<Record<string, string>>;
    readonly links: Readonly<Record<string, string>>;
}

const PACKAGES_FOLDER = "node_modules";
const INSTALLED_PACKAGE_FOLDER = /^node_modules\/(?:@[^/]+\/)?[^/]+/;
const PARENT_FOLDER = "../";

function installedPackageManifests(paths: readonly string[]): string[] {
    const folders = paths.flatMap(path => INSTALLED_PACKAGE_FOLDER.exec(path)?.[0] ?? []);
    return [...new Set(folders)].map(folder => `${folder}/${PACKAGE_MANIFEST_FILE}`);
}

export function readEngineSources(): EngineSources {
    const rootNames = [...browserEntryPoints().map(entryPointBarrel), FEATURE_CONSTANTS_DECLARATION];
    const program = ts.createProgram({rootNames, options: projectCompilerOptions(), host: compilerHostOf(DISK_FILE_SYSTEM)});
    const files = new Map(program.getSourceFiles().map(file => [repoRelative(file.fileName), file.text]));
    const outside = [...files.keys()].filter(path => path.startsWith(PARENT_FOLDER));
    if (outside.length > 0) throw new Error(`the engine uses files outside its repository: ${outside.join(", ")}`);
    const manifests = [PACKAGE_MANIFEST_FILE, ...ENGINE_PACKAGES.map(({folder}) => repoRelative(join(folder, PACKAGE_MANIFEST_FILE))), ...installedPackageManifests([...files.keys()])];
    for (const path of manifests) files.set(path, DISK_FILE_SYSTEM.readText(join(REPO_ROOT, path)));
    return {files: Object.fromEntries(files), links: Object.fromEntries(ENGINE_PACKAGES.map(({name, folder}) => [`${PACKAGES_FOLDER}/${name}`, repoRelative(folder)]))};
}

export function mountEngineSources(fileSystem: MemoryFileSystem, {files, links}: EngineSources): void {
    for (const [path, text] of Object.entries(files)) fileSystem.writeText(join(REPO_ROOT, path), text);
    for (const [path, target] of Object.entries(links)) fileSystem.link(join(REPO_ROOT, path), join(REPO_ROOT, target));
}
