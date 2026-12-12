import {migrateDocumentJson} from "../scene/documentMigrations";
import type {DocumentMigrations} from "../scene/documentMigrations";
import {describeJson, isSceneJsonObject} from "../scene/sceneDocument";
import type {SceneJsonObject, SceneJsonValue} from "../scene/sceneDocument";
import {decodeBlueprintJson} from "./blueprintDecoding";
import type {BlueprintDocument, BlueprintNode, BlueprintVariable} from "./blueprintDocument";
import type {BlueprintValue} from "./blueprintValues";

export const BLUEPRINT_FILE_FORMAT = "jsengine-blueprint";
export const BLUEPRINT_FILE_VERSION = 1;
export const BLUEPRINT_FILE_SUFFIX = ".blueprint.json";
export const BLUEPRINT_FILE_MIGRATIONS: DocumentMigrations = {currentVersion: BLUEPRINT_FILE_VERSION, steps: []};

const FILE_TEXT_INDENT_SPACES = 2;
const FILE_TEXT_END = "\n";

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
    return typeof value === "object" ? [...value] : value;
}

function variableJson(variable: BlueprintVariable): SceneJsonObject {
    return {name: variable.name, type: variable.type, default: valueJson(variable.default)};
}

function nodeJson(node: BlueprintNode): SceneJsonObject {
    return {id: node.id, type: node.type, at: [...node.at], values: node.values};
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
        links: document.links.map(([from, to]) => [from, to]),
        functions: [...document.functions],
    };
}

export function blueprintFileText(document: BlueprintDocument): string {
    return JSON.stringify(blueprintFileJson(document), null, FILE_TEXT_INDENT_SPACES) + FILE_TEXT_END;
}
