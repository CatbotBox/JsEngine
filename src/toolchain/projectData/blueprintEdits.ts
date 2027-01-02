import {BLUEPRINT_PIN_SEPARATOR} from "../../engine/blueprints/blueprintDocument";
import type {BlueprintDocument, BlueprintNode} from "../../engine/blueprints/blueprintDocument";
import {blueprintFileJson, blueprintFileText, parseBlueprintFile} from "../../engine/blueprints/blueprintFile";
import {errorText} from "../../engine/debugging/errorText";
import type {SceneJsonObject, SceneJsonValue} from "../../engine/scene";
import {CliError, usageError} from "../cliArguments";
import {withLineBreaksOf} from "../documentLineBreaks";
import {addressedNodes, nodeAddress} from "./blueprintInspection";
import type {AddressedNode} from "./blueprintInspection";
import {validNamesHint} from "./closeMatchHint";
import type {ProjectFile} from "./projectFiles";
import type {EditOutcome} from "./sceneEdits";
import {valueChangeText} from "./valueChangeText";

export interface BlueprintEdit {
    readonly text: string;
    readonly outcome: EditOutcome;
}

const VARIABLES_PREFIX = "variables.";
const SETTABLE = "<node>.<key> or variables.<name>";

export function parsedBlueprint(file: ProjectFile, text: string): BlueprintDocument {
    try {
        return parseBlueprintFile(text, file.projectPath);
    } catch (error) {
        throw new CliError(errorText(error));
    }
}

function outcomeOf(field: string, value: SceneJsonValue, previous: SceneJsonValue): EditOutcome {
    return {summary: valueChangeText(field, value, previous), json: {op: "set", field, value, previous}};
}

function checkedText(file: ProjectFile, original: string, json: SceneJsonObject): string {
    try {
        return withLineBreaksOf(original, blueprintFileText(parseBlueprintFile(json, file.projectPath)));
    } catch (error) {
        throw usageError(errorText(error));
    }
}

function withVariableDefault(file: ProjectFile, original: string, document: BlueprintDocument, name: string, value: SceneJsonValue): BlueprintEdit {
    const variable = document.variables.find(candidate => candidate.name === name);
    if (variable === undefined) throw usageError(`${file.projectPath} has no variable "${name}"${validNamesHint(name, document.variables.map(candidate => candidate.name))}`);
    const json = blueprintFileJson(document);
    const variables = document.variables.map(candidate => ({...candidate, default: candidate === variable ? value : candidate.default})) as unknown as SceneJsonValue;
    return {text: checkedText(file, original, {...json, variables}), outcome: outcomeOf(VARIABLES_PREFIX + name, value, variable.default as SceneJsonValue)};
}

function addressedValue(document: BlueprintDocument, field: string): {readonly addressed: AddressedNode, readonly key: string} | undefined {
    for (const addressed of addressedNodes(document)) {
        const prefix = nodeAddress(addressed) + BLUEPRINT_PIN_SEPARATOR;
        if (field.startsWith(prefix) && field.length > prefix.length) return {addressed, key: field.slice(prefix.length)};
    }
    return undefined;
}

export function setBlueprintValue(file: ProjectFile, original: string, field: string, value: SceneJsonValue): BlueprintEdit {
    const document = parsedBlueprint(file, original);
    if (field.startsWith(VARIABLES_PREFIX)) return withVariableDefault(file, original, document, field.slice(VARIABLES_PREFIX.length), value);
    const found = addressedValue(document, field);
    if (found === undefined) {
        const [nodeName] = field.split(BLUEPRINT_PIN_SEPARATOR);
        throw usageError(`${file.projectPath} has no node for "${field}"; give ${SETTABLE}${validNamesHint(nodeName, addressedNodes(document).map(nodeAddress), `jsengine inspect blueprint ${file.projectPath}`)}`);
    }
    const {addressed: {graph, node}, key} = found;
    const edited: BlueprintNode = {...node, values: {...node.values, [key]: value}};
    const withEdited = (nodes: readonly BlueprintNode[]) => nodes.map(candidate => candidate === node ? edited : candidate);
    const changed: BlueprintDocument = graph.functionNameOrNone === undefined
        ? {...document, nodes: withEdited(document.nodes)}
        : {...document, functions: document.functions.map(each => each.name === graph.functionNameOrNone ? {...each, nodes: withEdited(each.nodes)} : each)};
    return {text: checkedText(file, original, blueprintFileJson(changed)), outcome: outcomeOf(field, value, node.values[key] ?? null)};
}
