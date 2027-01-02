import {saveFile} from "../../editor/desktop/savedFiles";
import {BLUEPRINT_FILE_SUFFIX, SCENE_FILE_SUFFIX} from "../../engine/project/projectManifest";
import {DATA_ASSET_FILE_SUFFIX, PREFAB_FILE_SUFFIX} from "../../engine/scene";
import type {SceneDocument, SceneJsonValue} from "../../engine/scene";
import {CliError, EXIT_SUCCESS, parseArguments, usageError} from "../cliArguments";
import type {ParsedOptions} from "../cliArguments";
import {printResult} from "../output/inspectionOutput";
import {setBlueprintValue} from "../projectData/blueprintEdits";
import {closeMatchHint} from "../projectData/closeMatchHint";
import {setDataAssetField} from "../projectData/dataAssetEdits";
import {dataAssetFileText, sceneFileText} from "../projectData/documentTexts";
import {parseObjectArgument, parseValueArgument} from "../projectData/fieldValueJson";
import {prepareGeneratedFiles} from "../projectData/generatedModules";
import type {GeneratedFilesUse} from "../projectData/generatedModules";
import {parsedDataAssetDocument, parsedSceneDocument, projectFileOf, readProjectFileText} from "../projectData/projectFiles";
import type {ProjectFile} from "../projectData/projectFiles";
import {editorSchemaRegistry} from "../projectData/projectRegistry";
import {SceneDocumentEditor} from "../projectData/sceneEdits";
import type {EditOutcome} from "../projectData/sceneEdits";
import {paintSceneTiles} from "../projectData/tilePaint";
import {PROJECT_OPTION} from "../targets";
import {requireScope} from "./command";
import type {CommandResult} from "./command";

type DataOp = "set" | "add-component" | "remove-component" | "create-entity" | "destroy-entity" | "reparent" | "rename" | "paint";

const DATA_OPS: readonly DataOp[] = ["set", "add-component", "remove-component", "create-entity", "destroy-entity", "reparent", "rename", "paint"];
const DOCUMENT_SUFFIXES: readonly string[] = [SCENE_FILE_SUFFIX, PREFAB_FILE_SUFFIX, DATA_ASSET_FILE_SUFFIX, BLUEPRINT_FILE_SUFFIX];
const OPTION_PREFIX = "--";
const SIBLING_INDEX = /^\d+$/;
const EMPTY_FIELDS = "{}";
const FILE_ONLY = 1;
const FILE_AND_ENTITY = 2;
const FILE_AND_NAME = 2;
const FILE_ENTITY_AND_TYPE = 3;
const FILE_ENTITY_AND_NAME = 3;
const FILE_ENTITY_AND_PARENT = 3;
const FILE_ENTITY_TYPE_AND_FIELDS = 4;
const FILE_ENTITY_PLACE_AND_TILE = 4;
const FIELD_AND_VALUE = 2;
const DRY_RUN_MARK = " (dry run; nothing written)";
const NO_CHANGE_MARK = " (no change)";

const OPTIONS = {
    project: PROJECT_OPTION,
    json: {kind: "flag"},
    "dry-run": {kind: "flag"},
    "no-generate": {kind: "flag"},
    parent: {kind: "value"},
    index: {kind: "value"},
    components: {kind: "value"},
    root: {kind: "flag"},
} as const;

const USAGES: Readonly<Record<DataOp, string>> = {
    "set": "<file> <entity> <Type.key[.path]> <value> [<Type.key> <value> ...], <file.asset.json> <field.path> <value> [...], or <file.blueprint.json> <node>.<key>|variables.<name> <value> [...]",
    "add-component": "<file> <entity> <Type> [fields as a JSON object]",
    "remove-component": "<file> <entity> <Type>",
    "create-entity": "<file> <name> [--parent <entity>] [--index <n>] [--components <JSON of Type: fields>]",
    "destroy-entity": "<file> <entity>",
    "reparent": "<file> <entity> <new parent> | --root [--index <n>]",
    "rename": "<file> <entity> <new name>",
    "paint": "<file> <entity> <column,row>[:<column,row>] <tile letter or name; . is empty>",
};

interface DataRequest {
    readonly op: DataOp;
    readonly positionals: readonly string[];
    readonly options: ParsedOptions;
}

interface FieldValuePair {
    readonly field: string;
    readonly value: SceneJsonValue;
}

interface EditedScene {
    readonly document: SceneDocument;
    readonly file: ProjectFile;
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

function setPairs(request: DataRequest, leading: number): FieldValuePair[] {
    const given = request.positionals.slice(leading);
    if (given.length === 0 || given.length % FIELD_AND_VALUE !== 0) throw usageError(`jsengine data set ${USAGES.set}: give a value after every field`);
    return given.flatMap((field, index) => index % FIELD_AND_VALUE === 0 ? [{field, value: parseValueArgument(given[index + 1])}] : []);
}

function joinedOutcome(outcomes: readonly EditOutcome[]): EditOutcome {
    if (outcomes.length === 1) return outcomes[0];
    return {summary: outcomes.map(outcome => outcome.summary).join("; "), json: {op: "set", edits: outcomes.map(outcome => outcome.json)}};
}

function editedBlueprint(request: DataRequest, file: ProjectFile, original: string): EditedText {
    if (request.op !== "set") throw usageError(`jsengine data ${request.op} edits scenes and prefabs; blueprints take set only`);
    let text = original;
    const outcomes = setPairs(request, FILE_ONLY).map(({field, value}) => {
        const edit = setBlueprintValue(file, text, field, value);
        text = edit.text;
        return edit.outcome;
    });
    return {text, outcome: joinedOutcome(outcomes)};
}

function editedAsset(request: DataRequest, file: ProjectFile, original: string): EditedText {
    if (request.op !== "set") throw usageError(`jsengine data ${request.op} edits scenes and prefabs; data assets take set only`);
    const pairs = setPairs(request, FILE_ONLY);
    const registry = editorSchemaRegistry(file.folder, generatedFilesUse(request.options));
    let document = parsedDataAssetDocument(file, original);
    const outcomes = pairs.map(({field, value}) => {
        const edit = setDataAssetField(document, field, value, {registry, projectFolder: file.folder, documentLabel: file.projectPath});
        document = edit.document;
        return edit.outcome;
    });
    return {text: dataAssetFileText(original, document), outcome: joinedOutcome(outcomes)};
}

function sceneOutcome(request: DataRequest, editor: SceneDocumentEditor, {document, file}: EditedScene): EditOutcome {
    const {op, options} = request;
    switch (op) {
        case "set": {
            const [, entity] = request.positionals;
            return joinedOutcome(setPairs(request, FILE_AND_ENTITY).map(({field, value}) => editor.setField(entity, field, value)));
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
            return editor.createEntity(name, options.value("parent"), siblingIndexOf(options), parseObjectArgument(options.value("components") ?? EMPTY_FIELDS, "--components"));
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
        case "paint": {
            const [, entityNameOrId, placeText, tileText] = requireArguments(request, FILE_ENTITY_PLACE_AND_TILE, FILE_ENTITY_PLACE_AND_TILE);
            return paintSceneTiles(editor, document, file.folder, file.projectPath, {entityNameOrId, placeText, tileText});
        }
    }
}

function editedScene(request: DataRequest, file: ProjectFile, original: string): EditedText {
    const document = parsedSceneDocument(file, original);
    const registry = editorSchemaRegistry(file.folder, generatedFilesUse(request.options));
    const editor = new SceneDocumentEditor(document, {registry, projectFolder: file.folder, documentLabel: file.projectPath});
    const outcome = sceneOutcome(request, editor, {document, file});
    return {text: sceneFileText(original, editor.edited()), outcome};
}

function checkScopes(op: DataOp, options: ParsedOptions): void {
    requireScope(options, ["parent", "components"], op === "create-entity", "data create-entity");
    requireScope(options, ["root"], op === "reparent", "data reparent");
    requireScope(options, ["index"], op === "create-entity" || op === "reparent", "data create-entity and reparent");
}

function printOutcome(file: ProjectFile, outcome: EditOutcome, written: boolean, changed: boolean, options: ParsedOptions): void {
    const mark = !changed ? NO_CHANGE_MARK : written ? "" : DRY_RUN_MARK;
    printResult(options, `${file.projectPath}: ${outcome.summary}${mark}`, {path: file.projectPath, ...outcome.json, changed, written});
}

async function saveCheckedBlueprint(file: ProjectFile, original: string, text: string, use: GeneratedFilesUse): Promise<void> {
    await saveFile(file.path, text);
    try {
        prepareGeneratedFiles(file.folder, use);
    } catch (error) {
        await saveFile(file.path, original);
        if (error instanceof CliError) throw new CliError(`${error.message}; ${file.projectPath} is as it was before`, error.details, error.exitCode);
        throw error;
    }
}

function editedTextOf(suffix: string, request: DataRequest, file: ProjectFile, original: string): EditedText {
    switch (suffix) {
        case DATA_ASSET_FILE_SUFFIX:
            return editedAsset(request, file, original);
        case BLUEPRINT_FILE_SUFFIX:
            return editedBlueprint(request, file, original);
        default:
            return editedScene(request, file, original);
    }
}

export async function dataCommand(args: readonly string[]): Promise<CommandResult> {
    const [op, ...rest] = args;
    if (op === undefined || op.startsWith(OPTION_PREFIX)) throw usageError(`jsengine data needs an operation first; use one of ${DATA_OPS.join(", ")}`);
    if (!isDataOp(op)) throw usageError(`unknown data operation "${op}"${closeMatchHint(op, DATA_OPS)}; use one of ${DATA_OPS.join(", ")}`);
    const {positionals, options} = parseArguments(`data ${op}`, rest, OPTIONS);
    checkScopes(op, options);
    const request: DataRequest = {op, positionals, options};
    const [fileArgument] = positionals;
    if (fileArgument === undefined) throw usageError(`jsengine data ${op} ${USAGES[op]}: give the file first`);
    const suffix = suffixOf(fileArgument);
    const file = projectFileOf(fileArgument, options.value("project"), suffix);
    const original = readProjectFileText(file);
    const edited = editedTextOf(suffix, request, file, original);
    const changed = edited.text !== original;
    const written = changed && !options.flag("dry-run");
    if (written && suffix === BLUEPRINT_FILE_SUFFIX) await saveCheckedBlueprint(file, original, edited.text, generatedFilesUse(options));
    else if (written) await saveFile(file.path, edited.text);
    printOutcome(file, edited.outcome, written, changed, options);
    return EXIT_SUCCESS;
}
