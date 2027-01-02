import {BLUEPRINT_FILE_SUFFIX, SCENE_FILE_SUFFIX} from "../../engine/project/projectManifest";
import {DATA_ASSET_FILE_SUFFIX, PREFAB_FILE_SUFFIX} from "../../engine/scene";
import {EXIT_SUCCESS, parseArguments, usageError} from "../cliArguments";
import type {ParsedOptions} from "../cliArguments";
import {OUTPUT_OPTIONS, outputExtentOf, printInspection} from "../output/inspectionOutput";
import {projectFolderOf, readProjectManifest} from "../project";
import {findInDataAsset, inspectDataAsset} from "../projectData/assetInspection";
import {parsedBlueprint} from "../projectData/blueprintEdits";
import {inspectBlueprint, inspectBlueprintNode} from "../projectData/blueprintInspection";
import {closeMatchHint} from "../projectData/closeMatchHint";
import {parseFieldPath, WHOLE_VALUE} from "../projectData/fieldPath";
import type {GeneratedFilesUse} from "../projectData/generatedModules";
import {DEFAULT_HEADLESS_BACKEND, HEADLESS_BACKENDS, playedUnorderedSystems, startedSystemOrder} from "../projectData/headlessSystemOrder";
import type {HeadlessBackend} from "../projectData/headlessSystemOrder";
import {projectFileOf, readDataAssetDocument, readProjectFileText, readSceneDocument} from "../projectData/projectFiles";
import {inspectProject} from "../projectData/projectInspection";
import {projectSchemaRegistry} from "../projectData/projectRegistry";
import {sceneEntityNamed} from "../projectData/sceneEntities";
import {inspectSceneEntity, inspectSceneField, inspectSceneTree} from "../projectData/sceneInspection";
import type {FieldSelection} from "../projectData/sceneInspection";
import {inspectSchemas} from "../projectData/schemaInspection";
import {systemOrderNode, systemsWith} from "../projectData/systemOrder";
import type {Inspection} from "../projectData/textTree";
import {unorderedSystemsNodes} from "../projectData/unorderedSystemsReport";
import {PROJECT_OPTION} from "../targets";
import {requireScope} from "./command";
import type {CommandResult} from "./command";

type InspectSubject = "schemas" | "systems" | "scene" | "prefab" | "asset" | "blueprint" | "project";

const INSPECT_SUBJECTS: readonly InspectSubject[] = ["schemas", "systems", "scene", "prefab", "asset", "blueprint", "project"];
const OPTION_PREFIX = "--";
const FILE_POSITION = 0;
const ADDRESS_POSITION = 1;
const FIELD_POSITION = 2;
const FILE_AND_ADDRESS_COUNT = 2;
const FILE_ENTITY_AND_FIELD_COUNT = 3;
const NO_POSITIONALS = 0;

const SCENE_HINT = "give an entity, or --find <part of a name or component>";
const NARROWER_HINTS: Readonly<Record<InspectSubject, string>> = {
    schemas: "give a type, a category or part of a name",
    systems: "--find <part of a name>",
    scene: SCENE_HINT,
    prefab: SCENE_HINT,
    asset: "give a field path, or --find <part of a field or text>",
    blueprint: "give a node",
    project: "see one file with inspect scene, prefab, asset or blueprint",
};

const OPTIONS = {
    project: PROJECT_OPTION,
    ...OUTPUT_OPTIONS,
    find: {kind: "value"},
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
    return outputExtentOf(options) === "full" ? "allFields" : "changedFields";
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
    const usage = `<file${suffix}> [entity name or id] [Type[.key[.path]]]`;
    requirePositionals(request, FILE_ENTITY_AND_FIELD_COUNT, usage);
    const {options, positionals} = request;
    const file = projectFileOf(requireFile(request, usage), options.value("project"), suffix);
    const document = readSceneDocument(file);
    const entityNameOrId = positionals[ADDRESS_POSITION], fieldText = positionals[FIELD_POSITION];
    requireScope(options, ["no-generate"], entityNameOrId !== undefined, `inspect ${request.subject} <file> <entity>`);
    requireScope(options, ["find"], entityNameOrId === undefined, `inspect ${request.subject} <file>`);
    if (entityNameOrId === undefined) return inspectSceneTree(document, file.projectPath, {extent: outputExtentOf(options), textOrNone: options.value("find")});
    const entity = sceneEntityNamed(document, entityNameOrId, file.projectPath);
    const registry = projectSchemaRegistry(file.folder, generatedFilesUse(options));
    if (fieldText === undefined) return inspectSceneEntity(registry, entity, file.projectPath, fieldSelectionOf(options));
    return inspectSceneField(registry, entity, file.projectPath, parseFieldPath(fieldText), fieldSelectionOf(options));
}

function inspectAsset(request: InspectRequest): Inspection {
    const usage = `<file${DATA_ASSET_FILE_SUFFIX}> [field.path]`;
    requirePositionals(request, FILE_AND_ADDRESS_COUNT, usage);
    const file = projectFileOf(requireFile(request, usage), request.options.value("project"), DATA_ASSET_FILE_SUFFIX);
    const fieldPathText = request.positionals[ADDRESS_POSITION], text = request.options.value("find");
    requireScope(request.options, ["find"], fieldPathText === undefined, "inspect asset <file>");
    const document = readDataAssetDocument(file);
    if (text !== undefined) return findInDataAsset(document, file.projectPath, text);
    return inspectDataAsset(document, file.projectPath, fieldPathText === undefined ? WHOLE_VALUE : parseFieldPath(fieldPathText));
}

function inspectBlueprintFile(request: InspectRequest): Inspection {
    const usage = `<file${BLUEPRINT_FILE_SUFFIX}> [node]`;
    requirePositionals(request, FILE_AND_ADDRESS_COUNT, usage);
    const file = projectFileOf(requireFile(request, usage), request.options.value("project"), BLUEPRINT_FILE_SUFFIX);
    const document = parsedBlueprint(file, readProjectFileText(file));
    const node = request.positionals[ADDRESS_POSITION];
    return node === undefined ? inspectBlueprint(document, file.projectPath) : inspectBlueprintNode(document, node, file.projectPath);
}

async function inspectSystems(request: InspectRequest): Promise<Inspection> {
    requirePositionals(request, NO_POSITIONALS, "no names");
    const folder = projectFolderOf(request.options.value("project"));
    const backend = (request.options.value("backend") ?? DEFAULT_HEADLESS_BACKEND) as HeadlessBackend;
    if (request.options.flag("unordered")) {
        const report = await playedUnorderedSystems(folder, backend, generatedFilesUse(request.options));
        return {json: {backend, ...report}, nodes: unorderedSystemsNodes(report)};
    }
    const everySystem = await startedSystemOrder(folder, backend, generatedFilesUse(request.options));
    const text = request.options.value("find");
    const systems = text === undefined ? everySystem : systemsWith(everySystem, text);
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
        case "blueprint":
            return inspectBlueprintFile(request);
        case "project":
            return inspectProjectManifest(request);
    }
}

export async function inspectCommand(args: readonly string[]): Promise<CommandResult> {
    const [subject, ...rest] = args;
    if (subject === undefined || subject.startsWith(OPTION_PREFIX)) throw usageError(`jsengine inspect needs what to inspect first; use one of ${INSPECT_SUBJECTS.join(", ")}`);
    if (!isInspectSubject(subject)) throw usageError(`unknown inspect subject "${subject}"${closeMatchHint(subject, INSPECT_SUBJECTS)}; use one of ${INSPECT_SUBJECTS.join(", ")}`);
    const {positionals, options} = parseArguments(`inspect ${subject}`, rest, OPTIONS);
    requireScope(options, ["backend", "unordered"], subject === "systems", "inspect systems");
    requireScope(options, ["no-generate"], subject === "schemas" || subject === "systems" || subject === "scene" || subject === "prefab", "inspect schemas, systems, scene and prefab");
    requireScope(options, ["find"], subject === "scene" || subject === "prefab" || subject === "asset" || (subject === "systems" && !options.flag("unordered")), "inspect scene, prefab, asset and systems");
    const inspection = await inspectionOf({subject, positionals, options});
    printInspection(options, inspection, NARROWER_HINTS[subject]);
    if (inspection.problem !== undefined) throw inspection.problem;
    return EXIT_SUCCESS;
}
