import {basename, join} from "path";
import {BLUEPRINT_FILE_SUFFIX, isBlueprintFile, parseBlueprintFile} from "../../engine/blueprints/blueprintFile";
import {CliError} from "../cliArguments";
import type {GeneratorOutput, ProjectGenerator} from "../generate/generatedHeader";
import type {ProjectSources} from "../generate/projectSources";
import {documentPathsUnder} from "../projectDocuments";
import {GENERATED_BLUEPRINTS_FOLDER} from "../projectLayout";
import {describeBlueprintProblem, isBlueprintError, isBlueprintWarning} from "./blueprintProblems";
import {BLUEPRINTS_GENERATOR_NAME, BLUEPRINTS_GENERATOR_VERSION, compileBlueprint} from "./compileBlueprint";
import {projectBlueprintCatalog} from "./projectBlueprintCatalog";
import type {BlueprintGraphFile} from "./projectBlueprintCatalog";

export const BLUEPRINT_PROBLEMS_ERROR = "the blueprint graphs have problems";

const GENERATED_SOURCE_EXTENSION = ".ts";
const NO_BLUEPRINTS: GeneratorOutput = {sources: [], warnings: []};

export function blueprintGeneratedFile(path: string): string {
    const name = basename(path);
    return `${GENERATED_BLUEPRINTS_FOLDER}/${name.slice(0, name.length - BLUEPRINT_FILE_SUFFIX.length)}${GENERATED_SOURCE_EXTENSION}`;
}

export function readBlueprintGraph({folder, fileSystem}: Pick<ProjectSources, "folder" | "fileSystem">, path: string, details: string[]): BlueprintGraphFile[] {
    try {
        return [{path, file: blueprintGeneratedFile(path), document: parseBlueprintFile(fileSystem.readText(join(folder, path)), path)}];
    } catch (error) {
        details.push(error instanceof Error ? error.message : String(error));
        return [];
    }
}

function checkOutputNames(graphs: readonly BlueprintGraphFile[], details: string[]): void {
    const writers = new Map<string, string>();
    for (const graph of graphs) {
        const key = graph.file.toLowerCase();
        const other = writers.get(key);
        if (other === undefined) writers.set(key, graph.path);
        else details.push(`${graph.path}: would write ${graph.file}, as ${other} does; rename one of them`);
    }
}

function blueprintsOf(sources: ProjectSources): GeneratorOutput {
    const paths = documentPathsUnder(sources.folder, isBlueprintFile, sources.fileSystem);
    if (paths.length === 0) return NO_BLUEPRINTS;
    const details: string[] = [];
    const graphs = paths.flatMap(path => readBlueprintGraph(sources, path, details));
    checkOutputNames(graphs, details);
    if (details.length > 0) throw new CliError(BLUEPRINT_PROBLEMS_ERROR, details);
    const catalog = projectBlueprintCatalog(sources, graphs);
    const compiled = graphs.map(graph => ({graph, result: compileBlueprint(graph.document, catalog, graph.path)}));
    const problems = compiled.flatMap(each => each.result.problems);
    const errors = problems.filter(isBlueprintError).map(describeBlueprintProblem);
    if (errors.length > 0) throw new CliError(BLUEPRINT_PROBLEMS_ERROR, errors);
    return {sources: compiled.map(({graph, result}) => ({file: graph.file, source: result.source})), warnings: problems.filter(isBlueprintWarning).map(describeBlueprintProblem)};
}

export const BLUEPRINTS_GENERATOR: ProjectGenerator = {
    name: BLUEPRINTS_GENERATOR_NAME,
    version: BLUEPRINTS_GENERATOR_VERSION,
    files: [],
    outputFolder: GENERATED_BLUEPRINTS_FOLDER,
    emitsProjectSources: true,
    generate: blueprintsOf,
};
