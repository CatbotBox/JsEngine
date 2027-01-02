import {join, relative} from "path";
import {textOrNone} from "../files/toolchainFileSystem";
import type {ToolchainFileSystem} from "../files/toolchainFileSystem";
import {REPO_ROOT} from "../repoPaths";
import {BLUEPRINTS_GENERATOR} from "../blueprints/blueprintsGenerator";
import {generatedFileStamp} from "./generatedHeader";
import type {GeneratedSource, ProjectGenerator} from "./generatedHeader";
import {ONE_SHOT_PROGRAM_HOST, ProjectSources, SOURCE_EXTENSION_PATTERN, toPosix} from "./projectSources";
import {compareText} from "../textOrder";
import type {ProjectProgramHost} from "./projectSources";
import {RESOURCES_GENERATOR} from "./resourceClasses";
import {GAME_GENERATOR} from "./gameModule";
import {HOSTED_PROJECTS_GENERATOR} from "./hostedProjectModules";
import {INPUT_ACTIONS_GENERATOR} from "./inputActions";
import {MAINS_GENERATOR} from "./mains";
import {SCHEMAS_GENERATOR} from "./schemas";
import {SYSTEMS_GENERATOR} from "./systems";

export const PROJECT_GENERATORS: readonly ProjectGenerator[] = [RESOURCES_GENERATOR, BLUEPRINTS_GENERATOR, SCHEMAS_GENERATOR, SYSTEMS_GENERATOR, GAME_GENERATOR, HOSTED_PROJECTS_GENERATOR, MAINS_GENERATOR, INPUT_ACTIONS_GENERATOR];
export const PROJECT_GENERATED_FILES: readonly string[] = PROJECT_GENERATORS.flatMap(generator => generator.files);

export type GeneratedFileState = "upToDate" | "missing" | "stale" | "otherVersion" | "unused";

export interface GeneratedFile {
    readonly generator: ProjectGenerator;
    readonly path: string;
    readonly source: string;
    readonly state: GeneratedFileState;
    readonly writtenByVersion?: number;
}

export interface GeneratedFiles {
    readonly files: readonly GeneratedFile[];
    readonly warnings: readonly string[];
    readonly typeDiagnostics?: readonly string[];
}

interface GeneratedProject {
    readonly folder: string;
    readonly fileSystem: ToolchainFileSystem;
}

export type SourcesInspection = (sources: ProjectSources) => readonly string[];

export type ProjectGeneration = (projectFolder: string) => GeneratedFiles;

const UNUSED_FILE_SOURCE = "";
const ANY_LINE_BREAK = /\r\n|\r|\n/g;
const LINE_FEED = "\n";
const NOT_A_PROJECT_GENERATOR = -1;

export function sameTextAcrossLineBreaks(first: string, second: string): boolean {
    return first === second || first.replace(ANY_LINE_BREAK, LINE_FEED) === second.replace(ANY_LINE_BREAK, LINE_FEED);
}

function stateOf(generator: ProjectGenerator, existing: string | undefined, source: string): Pick<GeneratedFile, "state" | "writtenByVersion"> {
    if (existing === undefined) return {state: "missing"};
    if (sameTextAcrossLineBreaks(existing, source)) return {state: "upToDate"};
    const stamp = generatedFileStamp(existing);
    const isOtherVersion = stamp !== undefined && stamp.generator === generator.name && stamp.version !== generator.version;
    return isOtherVersion ? {state: "otherVersion", writtenByVersion: stamp.version} : {state: "stale"};
}

function checkGeneratedSource({folder, fileSystem}: GeneratedProject, generator: ProjectGenerator, generated: GeneratedSource): GeneratedFile {
    const path = join(folder, generated.file);
    return {generator, path, source: generated.source, ...stateOf(generator, textOrNone(fileSystem, path), generated.source)};
}

function unusedGeneratedFile({folder, fileSystem}: GeneratedProject, generator: ProjectGenerator, file: string): GeneratedFile | undefined {
    const path = join(folder, file), existing = textOrNone(fileSystem, path);
    if (existing === undefined) return undefined;
    const stamp = generatedFileStamp(existing);
    if (stamp?.generator !== generator.name) return undefined;
    return {generator, path, source: UNUSED_FILE_SOURCE, state: "unused"};
}

function filesInOutputFolder(project: GeneratedProject, generator: ProjectGenerator): string[] {
    const folder = generator.outputFolder;
    if (folder === undefined || !project.fileSystem.isFolder(join(project.folder, folder))) return [];
    return project.fileSystem.entriesOf(join(project.folder, folder))
        .filter(entry => entry.isFile() && SOURCE_EXTENSION_PATTERN.test(entry.name))
        .map(entry => `${folder}/${entry.name}`)
        .sort(compareText);
}

function unusedGeneratedFiles(project: GeneratedProject, generator: ProjectGenerator, emitted: readonly GeneratedSource[]): GeneratedFile[] {
    const emittedFiles = new Set(emitted.map(generated => generated.file));
    return [...generator.files, ...filesInOutputFolder(project, generator)]
        .filter(file => !emittedFiles.has(file))
        .flatMap(file => unusedGeneratedFile(project, generator, file) ?? []);
}

export function projectSourcesBefore(target: ProjectGenerator, projectFolder: string, programHost: ProjectProgramHost): ProjectSources {
    const position = PROJECT_GENERATORS.indexOf(target);
    if (position === NOT_A_PROJECT_GENERATOR) throw new Error(`${target.name} is not one of the project generators`);
    const sources = ProjectSources.read(projectFolder, REPO_ROOT, programHost);
    for (const generator of PROJECT_GENERATORS.slice(0, position)) {
        if (generator.emitsProjectSources !== true) continue;
        for (const generated of generator.generate(sources).sources) sources.includeGeneratedSource(generated);
    }
    return sources;
}

function generatedFilesOf(sources: ProjectSources): GeneratedFiles {
    const files: GeneratedFile[] = [];
    const warnings: string[] = [];
    for (const {path, sources: hostedSources} of sources.hostedProjects) {
        const hosted = generatedFilesOf(hostedSources);
        files.push(...hosted.files);
        warnings.push(...hosted.warnings.map(warning => `${path}: ${warning}`));
    }
    for (const generator of PROJECT_GENERATORS) {
        const output = generator.generate(sources);
        if (generator.emitsProjectSources === true) for (const generated of output.sources) sources.includeGeneratedSource(generated);
        warnings.push(...output.warnings);
        for (const generated of output.sources) files.push(checkGeneratedSource(sources, generator, generated));
        files.push(...unusedGeneratedFiles(sources, generator, output.sources));
    }
    return {files, warnings};
}

export function checkGeneratedFiles(projectFolder: string, programHost: ProjectProgramHost = ONE_SHOT_PROGRAM_HOST): GeneratedFiles {
    return generatedFilesOf(ProjectSources.read(projectFolder, REPO_ROOT, programHost));
}

function sourcesWithWrittenFiles(sources: ProjectSources, programHost: ProjectProgramHost): ProjectSources {
    programHost.rereadChangedFiles();
    return sources.snapshot();
}

export function writeGeneratedFiles(projectFolder: string, programHost: ProjectProgramHost = ONE_SHOT_PROGRAM_HOST, inspectTypes?: SourcesInspection): GeneratedFiles {
    const sources = ProjectSources.read(projectFolder, REPO_ROOT, programHost);
    const generated = generatedFilesOf(sources);
    const outdatedFiles = generated.files.filter(each => each.state !== "upToDate");
    for (const file of outdatedFiles) {
        if (file.state === "unused") {
            sources.fileSystem.remove(file.path);
            continue;
        }
        sources.fileSystem.writeText(file.path, file.source);
    }
    if (inspectTypes === undefined) return generated;
    const currentSources = outdatedFiles.length === 0 ? sources : sourcesWithWrittenFiles(sources, programHost);
    return {...generated, typeDiagnostics: inspectTypes(currentSources)};
}

export function generatedFilePaths(projectFolder: string, generated: GeneratedFiles): string[] {
    return [...new Set([...PROJECT_GENERATED_FILES, ...generated.files.map(file => toPosix(relative(projectFolder, file.path)))])];
}

export function describeGeneratedFileState(file: GeneratedFile): string {
    switch (file.state) {
        case "upToDate":
            return "is up to date";
        case "missing":
            return "is missing";
        case "stale":
            return "is stale";
        case "otherVersion":
            return `was written by ${file.generator.name} v${file.writtenByVersion}, this jsengine has v${file.generator.version}`;
        case "unused":
            return "is no longer generated for this project";
    }
}
