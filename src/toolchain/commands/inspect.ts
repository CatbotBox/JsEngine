import {SCENE_FILE_SUFFIX} from "../../engine/project/projectManifest";
import {DATA_ASSET_FILE_SUFFIX, PREFAB_FILE_SUFFIX} from "../../engine/scene";
import {EXIT_SUCCESS, parseArguments, usageError} from "../cliArguments";
import type {ParsedOptions} from "../cliArguments";
import {projectFolderOf, readProjectManifest} from "../project";
import {inspectDataAsset} from "../projectData/assetInspection";
import {parseFieldPath, WHOLE_VALUE} from "../projectData/fieldPath";
import type {GeneratedFilesUse} from "../projectData/generatedModules";
import {DEFAULT_HEADLESS_BACKEND, HEADLESS_BACKENDS, playedUnorderedSystems, startedSystemOrder} from "../projectData/headlessSystemOrder";
import type {HeadlessBackend} from "../projectData/headlessSystemOrder";
import {projectFileOf, readDataAssetDocument, readSceneDocument} from "../projectData/projectFiles";
import {inspectProject} from "../projectData/projectInspection";
import {projectSchemaRegistry} from "../projectData/projectRegistry";
import {sceneEntityNamed} from "../projectData/sceneEntities";
import {inspectSceneEntity, inspectSceneTree} from "../projectData/sceneInspection";
import type {FieldSelection} from "../projectData/sceneInspection";
import {inspectSchemas} from "../projectData/schemaInspection";
import {systemOrderNode} from "../projectData/systemOrder";
import {jsonText, textTreeLines} from "../projectData/textTree";
import type {Inspection} from "../projectData/textTree";
import {unorderedSystemsNodes} from "../projectData/unorderedSystemsReport";
import {PROJECT_OPTION} from "../targets";
import {requireScope} from "./command";
import type {CommandResult} from "./command";

type InspectSubject = "schemas" | "systems" | "scene" | "prefab" | "asset" | "project";

const INSPECT_SUBJECTS: readonly InspectSubject[] = ["schemas", "systems", "scene", "prefab", "asset", "project"];
const OPTION_PREFIX = "--";
const LINE_END = "\n";
const FILE_POSITION = 0;
const ADDRESS_POSITION = 1;
const FILE_AND_ADDRESS_COUNT = 2;
const NO_POSITIONALS = 0;

const OPTIONS = {
    project: PROJECT_OPTION,
    json: {kind: "flag"},
    all: {kind: "flag"},
    backend: {kind: "value", values: HEADLESS_BACKENDS},
    unordered: {kind: "flag"},
    "no-generate": {kind: "flag"},
} as const;

interface InspectRequest {
    readonly subject: InspectSubject;
    readonly positionals: readonly string[];
    readonly options: ParsedOptions;
}

function isInspectSubject(value: string): value is InspectSubject {
    return INSPECT_SUBJECTS.some(subject => subject === value);
}

function generatedFilesUse(options: ParsedOptions): GeneratedFilesUse {
    return options.flag("no-generate") ? "asTheyAre" : "regenerate";
}

function fieldSelectionOf(options: ParsedOptions): FieldSelection {
    return options.flag("all") ? "allFields" : "changedFields";
}

function requirePositionals(request: InspectRequest, maxCount: number, usage: string): void {
    const extra = request.positionals[maxCount];
    if (extra !== undefined) throw usageError(`jsengine inspect ${request.subject} takes ${usage}; drop "${extra}"`);
}

function requireFile(request: InspectRequest, usage: string): string {
    const file = request.positionals[FILE_POSITION];
    if (file === undefined) throw usageError(`jsengine inspect ${request.subject} needs a file: ${usage}`);
    return file;
}

function inspectSceneOrPrefab(request: InspectRequest, suffix: string): Inspection {
    const usage = `<file${suffix}> [entity name or id]`;
    requirePositionals(request, FILE_AND_ADDRESS_COUNT, usage);
    const file = projectFileOf(requireFile(request, usage), request.options.value("project"), suffix);
    const document = readSceneDocument(file);
    const entityNameOrId = request.positionals[ADDRESS_POSITION];
    requireScope(request.options, ["all", "no-generate"], entityNameOrId !== undefined, `inspect ${request.subject} <file> <entity>`);
    if (entityNameOrId === undefined) return inspectSceneTree(document, file.projectPath);
    const entity = sceneEntityNamed(document, entityNameOrId, file.projectPath);
    const registry = projectSchemaRegistry(file.folder, generatedFilesUse(request.options));
    return inspectSceneEntity(registry, entity, file.projectPath, fieldSelectionOf(request.options));
}

function inspectAsset(request: InspectRequest): Inspection {
    const usage = `<file${DATA_ASSET_FILE_SUFFIX}> [field.path]`;
    requirePositionals(request, FILE_AND_ADDRESS_COUNT, usage);
    const file = projectFileOf(requireFile(request, usage), request.options.value("project"), DATA_ASSET_FILE_SUFFIX);
    const fieldPathText = request.positionals[ADDRESS_POSITION];
    return inspectDataAsset(readDataAssetDocument(file), file.projectPath, fieldPathText === undefined ? WHOLE_VALUE : parseFieldPath(fieldPathText));
}

async function inspectSystems(request: InspectRequest): Promise<Inspection> {
    requirePositionals(request, NO_POSITIONALS, "no names");
    const folder = projectFolderOf(request.options.value("project"));
    const backend = (request.options.value("backend") ?? DEFAULT_HEADLESS_BACKEND) as HeadlessBackend;
    if (request.options.flag("unordered")) {
        const report = await playedUnorderedSystems(folder, backend, generatedFilesUse(request.options));
        return {json: {backend, ...report}, nodes: unorderedSystemsNodes(report)};
    }
    const systems = await startedSystemOrder(folder, backend, generatedFilesUse(request.options));
    return {json: {backend, systems}, nodes: systems.map(systemOrderNode)};
}

function inspectProjectManifest(request: InspectRequest): Inspection {
    requirePositionals(request, NO_POSITIONALS, "no names");
    const folder = projectFolderOf(request.options.value("project"));
    return inspectProject(folder, readProjectManifest(folder));
}

function inspectProjectSchemas(request: InspectRequest): Inspection {
    const folder = projectFolderOf(request.options.value("project"));
    return inspectSchemas(projectSchemaRegistry(folder, generatedFilesUse(request.options)), request.positionals);
}

async function inspectionOf(request: InspectRequest): Promise<Inspection> {
    switch (request.subject) {
        case "schemas":
            return inspectProjectSchemas(request);
        case "systems":
            return await inspectSystems(request);
        case "scene":
            return inspectSceneOrPrefab(request, SCENE_FILE_SUFFIX);
        case "prefab":
            return inspectSceneOrPrefab(request, PREFAB_FILE_SUFFIX);
        case "asset":
            return inspectAsset(request);
        case "project":
            return inspectProjectManifest(request);
    }
}

type InspectOutput = "text" | "json";

function outputOf(options: ParsedOptions): InspectOutput {
    return options.flag("json") ? "json" : "text";
}

function printInspection(inspection: Inspection, output: InspectOutput): void {
    const text = output === "json" ? jsonText(inspection.json) : textTreeLines(inspection.nodes).join(LINE_END);
    process.stdout.write(text.length === 0 ? text : text + LINE_END);
}

export async function inspectCommand(args: readonly string[]): Promise<CommandResult> {
    const [subject, ...rest] = args;
    if (subject === undefined || subject.startsWith(OPTION_PREFIX)) throw usageError(`jsengine inspect needs what to inspect first; use one of ${INSPECT_SUBJECTS.join(", ")}`);
    if (!isInspectSubject(subject)) throw usageError(`unknown inspect subject "${subject}"; use one of ${INSPECT_SUBJECTS.join(", ")}`);
    const {positionals, options} = parseArguments(`inspect ${subject}`, rest, OPTIONS);
    requireScope(options, ["backend", "unordered"], subject === "systems", "inspect systems");
    requireScope(options, ["no-generate"], subject === "schemas" || subject === "systems" || subject === "scene" || subject === "prefab", "inspect schemas, systems, scene and prefab");
    requireScope(options, ["all"], subject === "scene" || subject === "prefab", "inspect scene and prefab");
    printInspection(await inspectionOf({subject, positionals, options}), outputOf(options));
    return EXIT_SUCCESS;
}
