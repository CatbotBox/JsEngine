import {PROJECTS_MANIFEST_KEY} from "../../engine/project/hostedProjectPaths";
import {PROJECT_MANIFEST_FILE} from "../../engine/project/projectManifest";
import {RENDER_BACKEND_KINDS} from "../../engine/rendering/renderBackend";
import type {RenderBackendKind} from "../../engine/rendering/renderBackend";
import {CliError} from "../cliArguments";
import {
    DEFAULT_ENTRY_FILE,
    GENERATED_HOSTED_PROJECTS_FOLDER,
    generatedBackendPassesExport,
    generatedBackendSchemasExport,
    generatedBackendSchemasFile,
    generatedBackendSystemsExport,
    generatedBackendSystemsFile,
    generatedHostedProjectFile,
    generatedHostedProjectsExport,
    generatedHostedProjectsFile,
    START_PROJECT_EXPORT,
} from "../projectLayout";
import {generatedFileHeader} from "./generatedHeader";
import type {GeneratedSource, GeneratorOutput, ProjectGenerator} from "./generatedHeader";
import {GENERATED_INDENT, generatedText, importLines} from "./generatedModule";
import type {ModuleExport} from "./generatedModule";
import {HOST_FEATURE_MAINS, HostFeatureCall, reachableHostFeatureMains} from "./hostFeatureMains";
import type {HostedProjectSources, ProjectSources} from "./projectSources";
import {projectReachabilityOf} from "./schemas";

export const HOSTED_PROJECTS_GENERATOR_NAME = "projects";
export const HOSTED_PROJECTS_GENERATOR_VERSION = 1;
export const HOSTED_PROJECTS_GENERATED_HEADER = generatedFileHeader(HOSTED_PROJECTS_GENERATOR_NAME, HOSTED_PROJECTS_GENERATOR_VERSION);

const ENGINE_CORE_ENTRY_POINT = "engine/core";
const ENGINE_HOSTED_WORLDS_ENTRY_POINT = "engine/hostedWorlds";
const TABLE_TYPE = "HostedProjectTable";
const NO_OUTPUT: GeneratorOutput = {sources: [], warnings: []};

function requireSeparateModules(paths: readonly string[]): void {
    const [backend] = RENDER_BACKEND_KINDS;
    const files = paths.map(path => generatedHostedProjectFile(path, backend));
    const sharing = paths.filter((_, index) => files.indexOf(files[index]) !== index);
    if (sharing.length > 0) throw new CliError(`"${PROJECTS_MANIFEST_KEY}" in ${PROJECT_MANIFEST_FILE} lists folders whose generated modules share a name; rename ${sharing.join(", ")}`);
}

function worldFeaturesOf(sources: ProjectSources, kind: RenderBackendKind): ModuleExport[] {
    return reachableHostFeatureMains(HOST_FEATURE_MAINS, projectReachabilityOf(sources), sources.manifest).flatMap(entry => {
        const runsHere = entry.workerBackends === undefined || entry.workerBackends.includes(kind);
        return entry.call === HostFeatureCall.WithWorld && entry.worker !== undefined && runsHere ? [entry.worker] : [];
    });
}

function prepareWorldLines(features: readonly ModuleExport[]): string[] {
    if (features.length === 0) return [];
    return ["", "export function prepareWorld(world: World): void {", ...features.map(feature => `${GENERATED_INDENT}${feature.name}(world);`), "}"];
}

function hostedProjectModule(sources: ProjectSources, hosted: HostedProjectSources, kind: RenderBackendKind): GeneratedSource {
    const file = generatedHostedProjectFile(hosted.path, kind);
    const specifierOf = (projectFile: string) => JSON.stringify(sources.importSpecifier(file, hosted.sources.projectModule(projectFile)));
    const features = worldFeaturesOf(hosted.sources, kind);
    const imports = importLines(sources, file, features.length === 0 ? [] : [
        {names: ["World"], module: sources.entryPointModule(ENGINE_CORE_ENTRY_POINT), typeOnly: true},
        ...features.map(feature => ({names: [feature.name], module: sources.entryPointModule(feature.entryPoint)})),
    ]);
    return {
        file,
        source: generatedText([
            HOSTED_PROJECTS_GENERATED_HEADER,
            ...imports,
            ...(imports.length === 0 ? [] : [""]),
            `export {${START_PROJECT_EXPORT}} from ${specifierOf(hosted.sources.manifest?.entry ?? DEFAULT_ENTRY_FILE)};`,
            `export {${generatedBackendSystemsExport(kind)} as backendSystems, ${generatedBackendPassesExport(kind)} as passes} from ${specifierOf(generatedBackendSystemsFile(kind))};`,
            `export {${generatedBackendSchemasExport(kind)} as hostSchemas} from ${specifierOf(generatedBackendSchemasFile(kind))};`,
            ...prepareWorldLines(features),
        ]),
    };
}

function hostedProjectTable(sources: ProjectSources, kind: RenderBackendKind): GeneratedSource {
    const file = generatedHostedProjectsFile(kind);
    const loaders = sources.hostedProjects.map(({path}) => {
        const module = sources.importSpecifier(file, sources.projectModule(generatedHostedProjectFile(path, kind)));
        return `${GENERATED_INDENT}${GENERATED_INDENT}${JSON.stringify(path)}: () => import(${JSON.stringify(module)}),`;
    });
    return {
        file,
        source: generatedText([
            HOSTED_PROJECTS_GENERATED_HEADER,
            ...importLines(sources, file, [{names: [TABLE_TYPE], module: sources.entryPointModule(ENGINE_HOSTED_WORLDS_ENTRY_POINT), typeOnly: true}]),
            "",
            `export const ${generatedHostedProjectsExport(kind)}: ${TABLE_TYPE} = {`,
            `${GENERATED_INDENT}backend: ${JSON.stringify(kind)},`,
            `${GENERATED_INDENT}projects: {`,
            ...loaders,
            `${GENERATED_INDENT}},`,
            "};",
        ]),
    };
}

function hostedProjectModulesOf(sources: ProjectSources): GeneratorOutput {
    const hostedProjects = sources.hostedProjects;
    if (hostedProjects.length === 0) return NO_OUTPUT;
    requireSeparateModules(hostedProjects.map(hosted => hosted.path));
    return {
        sources: RENDER_BACKEND_KINDS.flatMap(kind => [hostedProjectTable(sources, kind), ...hostedProjects.map(hosted => hostedProjectModule(sources, hosted, kind))]),
        warnings: [],
    };
}

export const HOSTED_PROJECTS_GENERATOR: ProjectGenerator = {
    name: HOSTED_PROJECTS_GENERATOR_NAME,
    version: HOSTED_PROJECTS_GENERATOR_VERSION,
    files: RENDER_BACKEND_KINDS.map(generatedHostedProjectsFile),
    outputFolder: GENERATED_HOSTED_PROJECTS_FOLDER,
    generate: hostedProjectModulesOf,
};
