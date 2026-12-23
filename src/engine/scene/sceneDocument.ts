export const SCENE_DOCUMENT_FORMAT = "jsengine-scene";
export const SCENE_DOCUMENT_VERSION = 3;
export const FIRST_SCENE_ENTITY_ID = 1;

const MAX_DESCRIBED_LENGTH = 60;
const SCENE_DOCUMENT_KIND = "Scene document";
const DOCUMENT_TEXT_INDENT_SPACES = 2;
const DOCUMENT_TEXT_END = "\n";

export type DocumentErrorOf = (key: string, expectation: string, actual: unknown) => Error;

export type SceneJsonValue = null | boolean | number | string | SceneJsonValue[] | SceneJsonObject;

export interface SceneJsonObject {
    [key: string]: SceneJsonValue;
}

export type SceneFieldValues = SceneJsonObject;

export interface SceneEntityRecord {
    id: number;
    name: string | null;
    enabled: boolean;
    siblingIndex?: number;
    components: { [componentName: string]: SceneFieldValues };
}

export interface SceneDocument {
    format: typeof SCENE_DOCUMENT_FORMAT;
    version: typeof SCENE_DOCUMENT_VERSION;
    nextEntityId?: number;
    entities: SceneEntityRecord[];
    resources?: { [resourceName: string]: SceneFieldValues };
}

export function describeJson(value: unknown): string {
    if (value === undefined) return "nothing";
    let text: string;
    try {
        text = JSON.stringify(value) ?? String(value);
    } catch {
        text = String(value);
    }
    return text.length > MAX_DESCRIBED_LENGTH ? text.slice(0, MAX_DESCRIBED_LENGTH) + "..." : text;
}

export function isSceneJsonObject(value: unknown): value is SceneJsonObject {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function sceneJsonEquals(a: SceneJsonValue, b: SceneJsonValue): boolean {
    if (a === b) return true;
    if (Array.isArray(a)) {
        if (!Array.isArray(b) || a.length !== b.length) return false;
        for (let i = 0; i < a.length; i++) if (!sceneJsonEquals(a[i], b[i])) return false;
        return true;
    }
    if (!isSceneJsonObject(a) || !isSceneJsonObject(b)) return false;
    const keys = Object.keys(a);
    if (keys.length !== Object.keys(b).length) return false;
    for (const key of keys) {
        const other = b[key];
        if (other === undefined || !sceneJsonEquals(a[key], other)) return false;
    }
    return true;
}

export function versionedDocumentJson(source: unknown, label: string, format: string, supportedVersion: number): SceneJsonObject {
    let value: unknown;
    try {
        value = typeof source === "string" ? JSON.parse(source) as unknown : source;
    } catch (error) {
        throw new Error(`${label} is not valid JSON: ${error instanceof Error ? error.message : String(error)}`);
    }
    if (!isSceneJsonObject(value)) throw documentError(label, "the document", "an object", value);
    if (value.format !== format) throw documentError(label, "format", JSON.stringify(format), value.format);
    const version = value.version;
    if (typeof version !== "number" || !Number.isSafeInteger(version)) throw documentError(label, "version", "a whole number", version);
    if (version !== supportedVersion) throw new Error(`${label}: version ${version} is ${version > supportedVersion ? "newer" : "older"} than the supported version ${supportedVersion}`);
    return value;
}

export function documentLabel(kind: string, path: string | undefined): string {
    return path === undefined ? kind : `${kind} "${path}"`;
}

export function documentErrorOf(label: string): DocumentErrorOf {
    return (key, expectation, actual) => documentError(label, key, expectation, actual);
}

export function documentError(label: string, path: string, expectation: string, actual: unknown): Error {
    return new Error(`${label}: ${path} must be ${expectation}, got ${describeJson(actual)}`);
}

function parseEntityId(id: unknown, path: string, label: string): number {
    if (typeof id !== "number" || !Number.isSafeInteger(id) || id < FIRST_SCENE_ENTITY_ID) {
        throw documentError(label, path, `a whole number >= ${FIRST_SCENE_ENTITY_ID}`, id);
    }
    return id;
}

function parseEntityRecord(value: unknown, path: string, label: string): SceneEntityRecord {
    if (!isSceneJsonObject(value)) throw documentError(label, path, "an object", value);
    const id = parseEntityId(value.id, `${path}.id`, label);
    const name = value.name ?? null;
    if (name !== null && typeof name !== "string") throw documentError(label, `${path}.name`, "a string or null", name);
    const enabled = value.enabled ?? true;
    if (typeof enabled !== "boolean") throw documentError(label, `${path}.enabled`, "true or false", enabled);
    const siblingIndex = value.siblingIndex;
    if (siblingIndex !== undefined && (typeof siblingIndex !== "number" || !Number.isSafeInteger(siblingIndex) || siblingIndex < 0)) {
        throw documentError(label, `${path}.siblingIndex`, "a whole number >= 0", siblingIndex);
    }
    const components = parseFieldValueGroups(value.components ?? {}, `${path}.components`, label);
    return siblingIndex === undefined ? {id, name, enabled, components} : {id, name, enabled, siblingIndex, components};
}

function parseFieldValueGroups(groups: SceneJsonValue, path: string, label: string): { [typeName: string]: SceneFieldValues } {
    if (!isSceneJsonObject(groups)) throw documentError(label, path, "an object", groups);
    const parsed: { [typeName: string]: SceneFieldValues } = {};
    for (const typeName of Object.keys(groups)) {
        const fields = groups[typeName];
        if (!isSceneJsonObject(fields)) throw documentError(label, `${path}.${typeName}`, "an object of field values", fields);
        parsed[typeName] = fields;
    }
    return parsed;
}

export function parseSceneDocument(source: unknown, documentPath?: string): SceneDocument {
    const label = documentLabel(SCENE_DOCUMENT_KIND, documentPath);
    const value = versionedDocumentJson(source, label, SCENE_DOCUMENT_FORMAT, SCENE_DOCUMENT_VERSION);
    const entities = value.entities;
    if (!Array.isArray(entities)) throw documentError(label, "entities", "an array", entities);
    const records = entities.map((entity, index) => parseEntityRecord(entity, `entities[${index}]`, label));
    const indexById = new Map<number, number>();
    records.forEach((record, index) => {
        const previous = indexById.get(record.id);
        if (previous !== undefined) {
            throw new Error(`${label}: entities[${index}].id ${record.id} repeats the id of entities[${previous}]`);
        }
        indexById.set(record.id, index);
    });
    const document: SceneDocument = {format: SCENE_DOCUMENT_FORMAT, version: SCENE_DOCUMENT_VERSION, entities: records};
    if (value.nextEntityId !== undefined) document.nextEntityId = parseEntityId(value.nextEntityId, "nextEntityId", label);
    if (value.resources !== undefined) document.resources = parseFieldValueGroups(value.resources, "resources", label);
    return document;
}

export function sceneDocumentText(document: SceneDocument | SceneJsonObject): string {
    return JSON.stringify(document, null, DOCUMENT_TEXT_INDENT_SPACES);
}

export function documentFileText(document: object): string {
    return JSON.stringify(document, null, DOCUMENT_TEXT_INDENT_SPACES) + DOCUMENT_TEXT_END;
}
