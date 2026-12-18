import {BLUEPRINT_FILE_SUFFIX} from "../project/projectManifest";
import {migrateDocumentJson} from "../scene/documentMigrations";
import type {DocumentMigrations} from "../scene/documentMigrations";
import {describeJson, isSceneJsonObject} from "../scene/sceneDocument";
import type {SceneJsonObject, SceneJsonValue} from "../scene/sceneDocument";
import {decodeBlueprintJson} from "./blueprintDecoding";
import type {BlueprintDocument, BlueprintFunction, BlueprintLink, BlueprintNode, BlueprintParameter, BlueprintVariable} from "./blueprintDocument";
import type {BlueprintValue} from "./blueprintValues";

export const BLUEPRINT_FILE_FORMAT = "jsengine-blueprint";
export const BLUEPRINT_FILE_VERSION = 1;
export {BLUEPRINT_FILE_SUFFIX};
export const BLUEPRINT_FILE_MIGRATIONS: DocumentMigrations = {currentVersion: BLUEPRINT_FILE_VERSION, steps: []};

const FILE_TEXT_INDENT = "  ";
const FILE_TEXT_END = "\n";
const ITEM_BREAK = ",\n";
const INLINE_ITEM_SEPARATOR = ", ";
const EMPTY_OBJECT_TEXT = "{}";

export function isBlueprintFile(path: string): boolean {
    return path.toLowerCase().endsWith(BLUEPRINT_FILE_SUFFIX);
}

function fileLabel(path: string | undefined): string {
    return path === undefined ? "Blueprint" : `Blueprint "${path}"`;
}

function fileError(path: string | undefined, key: string, expectation: string, actual: unknown): Error {
    return new Error(`${fileLabel(path)}: ${key} must be ${expectation}, got ${describeJson(actual)}`);
}

export function migrateBlueprintJson(source: unknown, path?: string): SceneJsonObject {
    let value: unknown;
    try {
        value = typeof source === "string" ? JSON.parse(source) as unknown : source;
    } catch (error) {
        throw new Error(`${fileLabel(path)} is not valid JSON: ${error instanceof Error ? error.message : String(error)}`);
    }
    if (!isSceneJsonObject(value)) throw fileError(path, "the document", "an object", value);
    if (value.format !== BLUEPRINT_FILE_FORMAT) throw fileError(path, "format", JSON.stringify(BLUEPRINT_FILE_FORMAT), value.format);
    const version = value.version;
    if (typeof version !== "number" || !Number.isSafeInteger(version)) throw fileError(path, "version", "a whole number", version);
    return migrateDocumentJson(value, version, BLUEPRINT_FILE_MIGRATIONS, fileLabel(path));
}

export function parseBlueprintFile(source: unknown, path?: string): BlueprintDocument {
    return decodeBlueprintJson(migrateBlueprintJson(source, path), (key, expectation, actual) => fileError(path, key, expectation, actual));
}

function valueJson(value: BlueprintValue): SceneJsonValue {
    return value !== null && typeof value === "object" ? [...value] : value;
}

function variableJson(variable: BlueprintVariable): SceneJsonObject {
    return {name: variable.name, type: variable.type, default: valueJson(variable.default)};
}

function nodeJson(node: BlueprintNode): SceneJsonObject {
    return {id: node.id, type: node.type, at: [...node.at], values: node.values};
}

function linkJson([from, to]: BlueprintLink): SceneJsonValue {
    return [from, to];
}

function parameterJson(parameter: BlueprintParameter): SceneJsonObject {
    return {name: parameter.name, type: parameter.type};
}

function functionJson(graphFunction: BlueprintFunction): SceneJsonObject {
    const {name, exported, inputs, outputs, nodes, links} = graphFunction;
    return {name, exported, inputs: inputs.map(parameterJson), outputs: outputs.map(parameterJson), nodes: nodes.map(nodeJson), links: links.map(linkJson)};
}

export function blueprintFileJson(document: BlueprintDocument): SceneJsonObject {
    const {component, settings} = document;
    return {
        format: BLUEPRINT_FILE_FORMAT,
        version: BLUEPRINT_FILE_VERSION,
        component: {name: component.name, category: component.category, requires: [...component.requires], includeDisabled: component.includeDisabled},
        variables: document.variables.map(variableJson),
        settings: {after: [...settings.after], before: [...settings.before], roles: settings.roles, predicted: settings.predicted},
        nodes: document.nodes.map(nodeJson),
        links: document.links.map(linkJson),
        functions: document.functions.map(functionJson),
    };
}

function isScalarJson(value: SceneJsonValue): value is null | boolean | number | string {
    return value === null || typeof value !== "object";
}

function jsonText(value: SceneJsonValue, indent: string): string {
    if (isScalarJson(value)) return JSON.stringify(value);
    const inner = indent + FILE_TEXT_INDENT;
    if (Array.isArray(value)) {
        if (value.every(isScalarJson)) return `[${value.map(item => JSON.stringify(item)).join(INLINE_ITEM_SEPARATOR)}]`;
        return `[\n${value.map(item => inner + jsonText(item, inner)).join(ITEM_BREAK)}\n${indent}]`;
    }
    const entries = Object.entries(value);
    if (entries.length === 0) return EMPTY_OBJECT_TEXT;
    return `{\n${entries.map(([key, item]) => `${inner}${JSON.stringify(key)}: ${jsonText(item, inner)}`).join(ITEM_BREAK)}\n${indent}}`;
}

export function blueprintJsonText(json: SceneJsonObject): string {
    return jsonText(json, "") + FILE_TEXT_END;
}

export function blueprintFileText(document: BlueprintDocument): string {
    return blueprintJsonText(blueprintFileJson(document));
}
