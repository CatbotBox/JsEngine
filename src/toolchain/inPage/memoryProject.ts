import {readFileSync} from "fs";
import {basename, join} from "path";
import {MemoryFileSystem} from "../files/memoryFileSystem";
import {documentPathsUnder} from "../projectDocuments";
import {mountEngineSources} from "./engineSources";
import type {EngineSources} from "./engineSources";
import {MEMORY_PROJECTS_FOLDER} from "./memoryProjectsFolder";

const TEST_FILE = /\.test\.tsx?$/;

export interface MemoryProject {
    readonly fileSystem: MemoryFileSystem;
    readonly folder: string;
}

export function projectFilePaths(projectFolder: string): string[] {
    return documentPathsUnder(projectFolder, name => !TEST_FILE.test(name));
}

export function projectHeldInMemory(projectFolder: string, engineSources: EngineSources): MemoryProject {
    const fileSystem = new MemoryFileSystem(), folder = join(MEMORY_PROJECTS_FOLDER, basename(projectFolder));
    mountEngineSources(fileSystem, engineSources);
    for (const path of projectFilePaths(projectFolder)) fileSystem.write(join(folder, path), readFileSync(join(projectFolder, path)));
    return {fileSystem, folder};
}
