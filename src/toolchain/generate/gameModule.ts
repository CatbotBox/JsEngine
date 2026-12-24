import type {ProjectResourceBinding} from "../../engine/project/projectManifest";
import type {ProjectSplash} from "../../engine/project/projectSplash";
import {GENERATED_GAME_FILE, GENERATED_SCHEMAS_EXPORT, GENERATED_SCHEMAS_FILE, GENERATED_SYSTEMS_EXPORT, GENERATED_SYSTEMS_FILE, START_PROJECT_EXPORT} from "../projectLayout";
import type {CatalogImageDecoder} from "./engineCatalog";
import {generatedFileHeader} from "./generatedHeader";
import type {GeneratorOutput, ProjectGenerator} from "./generatedHeader";
import {GENERATED_INDENT, generatedText, importLines} from "./generatedModule";
import type {ModuleImport} from "./generatedModule";
import type {ProjectSources} from "./projectSources";
import {projectReachabilityOf} from "./schemas";

export const GAME_GENERATOR_NAME = "game";
export const GAME_GENERATOR_VERSION = 4;
export const GAME_GENERATED_HEADER = generatedFileHeader(GAME_GENERATOR_NAME, GAME_GENERATOR_VERSION);

const ENGINE_ASSETS_ENTRY_POINT = "engine/assets";
const ENGINE_CORE_ENTRY_POINT = "engine/core";
const ENGINE_HOSTED_WORLDS_ENTRY_POINT = "engine/hostedWorlds";
const ENGINE_PROJECT_ENTRY_POINT = "engine/project";
const RESOURCES_CONSTANT = "projectResources";
const START_SCENE_CONSTANT = "projectStartScene";
const IMAGE_DECODERS_CONSTANT = "projectImageDecoders";
const SPLASH_CONSTANT = "projectSplash";
const HOSTED_PROJECTS_CONSTANT = "projectHostedProjects";
const HOSTED_PROJECTS_INSTALLER = "installHostedProjects";
const SPLASH_SHOW_FUNCTION = "showProjectSplash";
const NO_RESOURCES: readonly ProjectResourceBinding[] = [];
const NO_HOSTED_PROJECTS: readonly string[] = [];

function resourceLines(resources: readonly ProjectResourceBinding[]): string[] {
    const declaration = `export const ${RESOURCES_CONSTANT}: readonly ProjectResourceBinding[] = [`;
    if (resources.length === 0) return [`${declaration}];`];
    return [
        declaration,
        ...resources.map(binding => `${GENERATED_INDENT}{type: ${JSON.stringify(binding.type)}, path: ${JSON.stringify(binding.path)}},`),
        "];",
    ];
}

function imageDecoderLine(decoders: readonly CatalogImageDecoder[]): string {
    return `export const ${IMAGE_DECODERS_CONSTANT}: readonly ImageDecoderEntry[] = [${decoders.map(decoder => decoder.source.name).join(", ")}];`;
}

function startSceneLine(startScene: string | undefined): string {
    return `export const ${START_SCENE_CONSTANT}: string | undefined = ${startScene === undefined ? "undefined" : JSON.stringify(startScene)};`;
}

function splashLines(splashOrNone: ProjectSplash | undefined): string[] {
    if (splashOrNone === undefined) return [];
    const fields = Object.entries(splashOrNone).map(([key, value]) => `${key}: ${JSON.stringify(value)}`).join(", ");
    return [`export const ${SPLASH_CONSTANT}: ProjectSplash = {${fields}};`, ""];
}

function hostedProjectsOf(sources: ProjectSources): readonly string[] {
    return sources.manifest?.projects ?? NO_HOSTED_PROJECTS;
}

function hostedProjectsLines(paths: readonly string[]): string[] {
    return paths.length === 0 ? [] : [`export const ${HOSTED_PROJECTS_CONSTANT}: readonly string[] = [${paths.map(path => JSON.stringify(path)).join(", ")}];`, ""];
}

function gameImports(sources: ProjectSources, decoders: readonly CatalogImageDecoder[]): ModuleImport[] {
    return [
        ...decoders.map(decoder => ({names: [decoder.source.name], module: sources.entryPointModule(decoder.source.entryPoint)})),
        {names: ["ImageDecoderEntry"], module: sources.entryPointModule(ENGINE_ASSETS_ENTRY_POINT), typeOnly: true},
        {names: ["World"], module: sources.entryPointModule(ENGINE_CORE_ENTRY_POINT), typeOnly: true},
        ...(hostedProjectsOf(sources).length === 0 ? [] : [{names: [HOSTED_PROJECTS_INSTALLER], module: sources.entryPointModule(ENGINE_HOSTED_WORLDS_ENTRY_POINT)}]),
        {names: [...(sources.manifest?.splash === undefined ? [] : [SPLASH_SHOW_FUNCTION]), "startGame"], module: sources.entryPointModule(ENGINE_PROJECT_ENTRY_POINT)},
        {names: ["ProjectHost", "ProjectResourceBinding", ...(sources.manifest?.splash === undefined ? [] : ["ProjectSplash"]), "StartedGame"], module: sources.entryPointModule(ENGINE_PROJECT_ENTRY_POINT), typeOnly: true},
        {names: [GENERATED_SCHEMAS_EXPORT], module: sources.projectModule(GENERATED_SCHEMAS_FILE)},
        {names: [GENERATED_SYSTEMS_EXPORT], module: sources.projectModule(GENERATED_SYSTEMS_FILE)},
    ];
}

function gameSource(sources: ProjectSources): string {
    const manifest = sources.manifest;
    const decoders = projectReachabilityOf(sources).imageDecoders;
    const hostedProjects = hostedProjectsOf(sources);
    return generatedText([
        GAME_GENERATED_HEADER,
        ...importLines(sources, GENERATED_GAME_FILE, gameImports(sources, decoders)),
        "",
        ...resourceLines(manifest?.resources ?? NO_RESOURCES),
        "",
        startSceneLine(manifest?.startScene),
        "",
        imageDecoderLine(decoders),
        "",
        ...splashLines(manifest?.splash),
        ...hostedProjectsLines(hostedProjects),
        `export function ${START_PROJECT_EXPORT}(world: World, {backendSystems = [], ...host}: ProjectHost = {}): Promise<StartedGame> {`,
        ...(hostedProjects.length === 0 ? [] : [`${GENERATED_INDENT}${HOSTED_PROJECTS_INSTALLER}(world, ${HOSTED_PROJECTS_CONSTANT}, host);`]),
        `${GENERATED_INDENT}return startGame(world, {`,
        ...(manifest?.splash === undefined ? [] : [`${GENERATED_INDENT}${GENERATED_INDENT}splash: {settings: ${SPLASH_CONSTANT}, show: ${SPLASH_SHOW_FUNCTION}},`]),
        `${GENERATED_INDENT}${GENERATED_INDENT}...host,`,
        `${GENERATED_INDENT}${GENERATED_INDENT}schemas: ${GENERATED_SCHEMAS_EXPORT},`,
        `${GENERATED_INDENT}${GENERATED_INDENT}imageDecoders: ${IMAGE_DECODERS_CONSTANT},`,
        `${GENERATED_INDENT}${GENERATED_INDENT}systems: [...backendSystems, ...${GENERATED_SYSTEMS_EXPORT}],`,
        `${GENERATED_INDENT}${GENERATED_INDENT}resources: ${RESOURCES_CONSTANT},`,
        `${GENERATED_INDENT}${GENERATED_INDENT}startScene: ${START_SCENE_CONSTANT},`,
        `${GENERATED_INDENT}});`,
        "}",
    ]);
}

function gameOf(sources: ProjectSources): GeneratorOutput {
    return {sources: [{file: GENERATED_GAME_FILE, source: gameSource(sources)}], warnings: []};
}

export const GAME_GENERATOR: ProjectGenerator = {
    name: GAME_GENERATOR_NAME,
    version: GAME_GENERATOR_VERSION,
    files: [GENERATED_GAME_FILE],
    generate: gameOf,
};
