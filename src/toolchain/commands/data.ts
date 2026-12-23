import {saveFile} from "../../editor/desktop/savedFiles";
import {SCENE_FILE_SUFFIX} from "../../engine/project/projectManifest";
import {DATA_ASSET_FILE_SUFFIX, PREFAB_FILE_SUFFIX} from "../../engine/scene";
import {EXIT_SUCCESS, parseArguments, usageError} from "../cliArguments";
import type {ParsedOptions} from "../cliArguments";
import {setDataAssetField} from "../projectData/dataAssetEdits";
import {dataAssetFileText, sceneFileText} from "../projectData/documentTexts";
import {parseObjectArgument, parseValueArgument} from "../projectData/fieldValueJson";
import type {GeneratedFilesUse} from "../projectData/generatedModules";
import {parsedDataAssetDocument, parsedSceneDocument, projectFileOf, readProjectFileText} from "../projectData/projectFiles";
import type {ProjectFile} from "../projectData/projectFiles";
import {editorSchemaRegistry} from "../projectData/projectRegistry";
import {SceneDocumentEditor} from "../projectData/sceneEdits";
import type {EditOutcome} from "../projectData/sceneEdits";
import {jsonText} from "../projectData/textTree";
import {PROJECT_OPTION} from "../targets";
import {requireScope} from "./command";
import type {CommandResult} from "./command";

type DataOp = "set" | "add-component" | "remove-component" | "create-entity" | "destroy-entity" | "reparent" | "rename";

const DATA_OPS: readonly DataOp[] = ["set", "add-component", "remove-component", "create-entity", "destroy-entity", "reparent", "rename"];
const DOCUMENT_SUFFIXES: readonly string[] = [SCENE_FILE_SUFFIX, PREFAB_FILE_SUFFIX, DATA_ASSET_FILE_SUFFIX];
const OPTION_PREFIX = "--";
const LINE_END = "\n";
const SIBLING_INDEX = /^\d+$/;
const EMPTY_FIELDS = "{}";
const FILE_AND_ENTITY = 2;
const FILE_AND_NAME = 2;
const FILE_ENTITY_AND_TYPE = 3;
const FILE_ENTITY_AND_NAME = 3;
const FILE_ENTITY_AND_PARENT = 3;
const FILE_FIELD_AND_VALUE = 3;
const FILE_ENTITY_FIELD_AND_VALUE = 4;
const FILE_ENTITY_TYPE_AND_FIELDS = 4;
const DRY_RUN_MARK = " (dry run; nothing written)";
const NO_CHANGE_MARK = " (no change)";

const OPTIONS = {
    project: PROJECT_OPTION,
    json: {kind: "flag"},
    "dry-run": {kind: "flag"},
    "no-generate": {kind: "flag"},
    parent: {kind: "value"},
    index: {kind: "value"},
    root: {kind: "flag"},
} as const;

const USAGES: Readonly<Record<DataOp, string>> = {
    "set": "<file> <entity> <Type.key[.path]> <value>, or <file.asset.json> <field.path> <value>",
    "add-component": "<file> <entity> <Type> [fields as a JSON object]",
    "remove-component": "<file> <entity> <Type>",
    "create-entity": "<file> <name> [--parent <entity>] [--index <n>]",
    "destroy-entity": "<file> <entity>",
    "reparent": "<file> <entity> <new parent> | --root [--index <n>]",
    "rename": "<file> <entity> <new name>",
};

interface DataRequest {
    readonly op: DataOp;
    readonly positionals: readonly string[];
    readonly options: ParsedOptions;
}

interface EditedText {
    readonly text: string;
    readonly outcome: EditOutcome;
}

function isDataOp(value: string): value is DataOp {
    return DATA_OPS.some(op => op === value);
}

function generatedFilesUse(options: ParsedOptions): GeneratedFilesUse {
    return options.flag("no-generate") ? "asTheyAre" : "regenerate";
}

function suffixOf(fileArgument: string): string {
    const lower = fileArgument.toLowerCase();
    const suffix = DOCUMENT_SUFFIXES.find(candidate => lower.endsWith(candidate));
    if (suffix === undefined) throw usageError(`jsengine data edits ${DOCUMENT_SUFFIXES.join(", ")} files; "${fileArgument}" is none of them`);
    return suffix;
}

function requireArguments(request: DataRequest, minCount: number, maxCount: number): readonly string[] {
    const {op, positionals} = request;
    const usage = `jsengine data ${op} ${USAGES[op]}`;
    if (positionals.length < minCount) throw usageError(`${usage}: missing ${minCount - positionals.length} argument(s)`);
    const extra = positionals[maxCount];
    if (extra !== undefined) throw usageError(`${usage}: drop "${extra}"`);
    return positionals;
}

function siblingIndexOf(options: ParsedOptions): number | undefined {
    const text = options.value("index");
    if (text === undefined) return undefined;
    if (!SIBLING_INDEX.test(text)) throw usageError(`--index must be a whole number >= 0; got "${text}"`);
    return Number(text);
}

function reparentTarget(request: DataRequest, newParent: string | undefined): string | undefined {
    const toRoot = request.options.flag("root");
    if (toRoot && newParent !== undefined) throw usageError(`jsengine data reparent takes a new parent or --root, not both; drop "${newParent}" or --root`);
    if (!toRoot && newParent === undefined) throw usageError(`jsengine data reparent needs a new parent, or --root to make the entity a root`);
    return newParent;
}

function editedAsset(request: DataRequest, file: ProjectFile, original: string): EditedText {
    if (request.op !== "set") throw usageError(`jsengine data ${request.op} edits scenes and prefabs; data assets take set only`);
    const [, fieldPath, value] = requireArguments(request, FILE_FIELD_AND_VALUE, FILE_FIELD_AND_VALUE);
    const registry = editorSchemaRegistry(file.folder, generatedFilesUse(request.options));
    const edit = setDataAssetField(parsedDataAssetDocument(file, original), fieldPath, parseValueArgument(value), {registry, projectFolder: file.folder, documentLabel: file.projectPath});
    return {text: dataAssetFileText(original, edit.document), outcome: edit.outcome};
}

function sceneOutcome(request: DataRequest, editor: SceneDocumentEditor): EditOutcome {
    const {op, options} = request;
    switch (op) {
        case "set": {
            const [, entity, fieldPath, value] = requireArguments(request, FILE_ENTITY_FIELD_AND_VALUE, FILE_ENTITY_FIELD_AND_VALUE);
            return editor.setField(entity, fieldPath, parseValueArgument(value));
        }
        case "add-component": {
            const [, entity, typeName, fields] = requireArguments(request, FILE_ENTITY_AND_TYPE, FILE_ENTITY_TYPE_AND_FIELDS);
            return editor.addComponent(entity, typeName, parseObjectArgument(fields ?? EMPTY_FIELDS, `the fields of ${typeName}`));
        }
        case "remove-component": {
            const [, entity, typeName] = requireArguments(request, FILE_ENTITY_AND_TYPE, FILE_ENTITY_AND_TYPE);
            return editor.removeComponent(entity, typeName);
        }
        case "create-entity": {
            const [, name] = requireArguments(request, FILE_AND_NAME, FILE_AND_NAME);
            return editor.createEntity(name, options.value("parent"), siblingIndexOf(options));
        }
        case "destroy-entity": {
            const [, entity] = requireArguments(request, FILE_AND_ENTITY, FILE_AND_ENTITY);
            return editor.destroyEntity(entity);
        }
        case "reparent": {
            const [, entity, newParent] = requireArguments(request, FILE_AND_ENTITY, FILE_ENTITY_AND_PARENT);
            return editor.reparent(entity, reparentTarget(request, newParent), siblingIndexOf(options));
        }
        case "rename": {
            const [, entity, name] = requireArguments(request, FILE_ENTITY_AND_NAME, FILE_ENTITY_AND_NAME);
            return editor.rename(entity, name);
        }
    }
}

function editedScene(request: DataRequest, file: ProjectFile, original: string): EditedText {
    const document = parsedSceneDocument(file, original);
    const registry = editorSchemaRegistry(file.folder, generatedFilesUse(request.options));
    const editor = new SceneDocumentEditor(document, {registry, projectFolder: file.folder, documentLabel: file.projectPath});
    const outcome = sceneOutcome(request, editor);
    return {text: sceneFileText(original, editor.edited()), outcome};
}

function checkScopes(op: DataOp, options: ParsedOptions): void {
    requireScope(options, ["parent"], op === "create-entity", "data create-entity");
    requireScope(options, ["root"], op === "reparent", "data reparent");
    requireScope(options, ["index"], op === "create-entity" || op === "reparent", "data create-entity and reparent");
}

function printOutcome(file: ProjectFile, outcome: EditOutcome, written: boolean, changed: boolean, options: ParsedOptions): void {
    if (options.flag("json")) {
        process.stdout.write(jsonText({path: file.projectPath, ...outcome.json, changed, written}) + LINE_END);
        return;
    }
    const mark = !changed ? NO_CHANGE_MARK : written ? "" : DRY_RUN_MARK;
    process.stdout.write(`${file.projectPath}: ${outcome.summary}${mark}${LINE_END}`);
}

export async function dataCommand(args: readonly string[]): Promise<CommandResult> {
    const [op, ...rest] = args;
    if (op === undefined || op.startsWith(OPTION_PREFIX)) throw usageError(`jsengine data needs an operation first; use one of ${DATA_OPS.join(", ")}`);
    if (!isDataOp(op)) throw usageError(`unknown data operation "${op}"; use one of ${DATA_OPS.join(", ")}`);
    const {positionals, options} = parseArguments(`data ${op}`, rest, OPTIONS);
    checkScopes(op, options);
    const request: DataRequest = {op, positionals, options};
    const [fileArgument] = positionals;
    if (fileArgument === undefined) throw usageError(`jsengine data ${op} ${USAGES[op]}: give the file first`);
    const suffix = suffixOf(fileArgument);
    const file = projectFileOf(fileArgument, options.value("project"), suffix);
    const original = readProjectFileText(file);
    const edited = suffix === DATA_ASSET_FILE_SUFFIX ? editedAsset(request, file, original) : editedScene(request, file, original);
    const changed = edited.text !== original;
    const written = changed && !options.flag("dry-run");
    if (written) await saveFile(file.path, edited.text);
    printOutcome(file, edited.outcome, written, changed, options);
    return EXIT_SUCCESS;
}
