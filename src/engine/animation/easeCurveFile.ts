import {structFields} from "../scene/componentSchemaBuilder";
import {migrateDocumentJson} from "../scene/documentMigrations";
import type {DocumentMigrations} from "../scene/documentMigrations";
import type {StructFieldType} from "../scene/fieldSchema";
import {describeJson, isSceneJsonObject} from "../scene/sceneDocument";
import type {SceneJsonObject} from "../scene/sceneDocument";
import {EaseCurve, easeCurveKeysProblem} from "./easeCurve";
import type {EaseCurveKey} from "./easeCurve";

export const EASE_CURVE_FILE_FORMAT = "jsengine-ease-curve";
export const EASE_CURVE_FILE_VERSION = 1;
export const EASE_CURVE_FILE_SUFFIX = ".curve.json";
export const EASE_CURVE_TYPE_NAME = "EaseCurve";
export const EASE_CURVE_KEY_TYPE_NAME = "EaseCurveKey";
export const EASE_CURVE_FILE_MIGRATIONS: DocumentMigrations = {currentVersion: EASE_CURVE_FILE_VERSION, steps: []};

const KEYS_KEY = "keys";
const FILE_TEXT_INDENT_SPACES = 2;
const FILE_TEXT_END = "\n";

export type EaseCurveErrorOf = (key: string, expectation: string, actual: unknown) => Error;

interface EditableEaseCurveKey {
    time: number;
    value: number;
    inTangent: number;
    outTangent: number;
}

function newEditableEaseCurveKey(): EditableEaseCurveKey {
    return {time: 0, value: 0, inTangent: 0, outTangent: 0};
}

export function easeCurveKeyFieldType(): StructFieldType {
    return {
        kind: "struct",
        typeName: EASE_CURVE_KEY_TYPE_NAME,
        fields: structFields<EditableEaseCurveKey>().number("time").number("value").number("inTangent").number("outTangent").build(),
        create: newEditableEaseCurveKey,
    };
}

export function easeCurveFieldType(): StructFieldType {
    return {
        kind: "struct",
        typeName: EASE_CURVE_TYPE_NAME,
        fields: [{key: KEYS_KEY, kind: "list", element: easeCurveKeyFieldType()}],
    };
}

export function isEaseCurveJson(json: SceneJsonObject): boolean {
    return Array.isArray(json[KEYS_KEY]);
}

export function isEaseCurveFile(path: string): boolean {
    return path.toLowerCase().endsWith(EASE_CURVE_FILE_SUFFIX);
}

function decodedKey(json: unknown, index: number, errorOf: EaseCurveErrorOf): EaseCurveKey {
    if (!isSceneJsonObject(json)) throw errorOf(`${KEYS_KEY}[${index}]`, `an object with "time", "value", "inTangent" and "outTangent"`, json);
    return {time: json.time as number, value: json.value as number, inTangent: json.inTangent as number, outTangent: json.outTangent as number};
}

export function decodeEaseCurveKeysJson(json: SceneJsonObject, errorOf: EaseCurveErrorOf): EaseCurveKey[] {
    const keys = json[KEYS_KEY];
    if (!Array.isArray(keys)) throw errorOf(KEYS_KEY, "an array of keys", keys);
    const decoded = keys.map((key, index) => decodedKey(key, index, errorOf));
    const problem = easeCurveKeysProblem(decoded);
    if (problem !== undefined) throw errorOf(problem.key, problem.expectation, problem.actual);
    return decoded;
}

export function encodeEaseCurveJson(curve: EaseCurve): SceneJsonObject {
    return {[KEYS_KEY]: curve.keys.map(key => ({time: key.time, value: key.value, inTangent: key.inTangent, outTangent: key.outTangent}))};
}

function fileLabel(path: string | undefined): string {
    return path === undefined ? "Ease curve" : `Ease curve "${path}"`;
}

function fileError(path: string | undefined, key: string, expectation: string, actual: unknown): Error {
    return new Error(`${fileLabel(path)}: ${key} must be ${expectation}, got ${describeJson(actual)}`);
}

export function easeCurveFileJson(curve: EaseCurve): SceneJsonObject {
    return {format: EASE_CURVE_FILE_FORMAT, version: EASE_CURVE_FILE_VERSION, ...encodeEaseCurveJson(curve)};
}

export function easeCurveFileText(document: SceneJsonObject): string {
    return JSON.stringify(document, null, FILE_TEXT_INDENT_SPACES) + FILE_TEXT_END;
}

export function migrateEaseCurveJson(source: unknown, path?: string): SceneJsonObject {
    let value: unknown;
    try {
        value = typeof source === "string" ? JSON.parse(source) as unknown : source;
    } catch (error) {
        throw new Error(`${fileLabel(path)} is not valid JSON: ${error instanceof Error ? error.message : String(error)}`);
    }
    if (!isSceneJsonObject(value)) throw fileError(path, "the document", "an object", value);
    if (value.format !== EASE_CURVE_FILE_FORMAT) throw fileError(path, "format", JSON.stringify(EASE_CURVE_FILE_FORMAT), value.format);
    const version = value.version;
    if (typeof version !== "number" || !Number.isSafeInteger(version)) throw fileError(path, "version", "a whole number", version);
    return migrateDocumentJson(value, version, EASE_CURVE_FILE_MIGRATIONS, fileLabel(path));
}

export function parseEaseCurveFile(source: unknown, path?: string): EaseCurve {
    const migrated = migrateEaseCurveJson(source, path);
    return new EaseCurve(decodeEaseCurveKeysJson(migrated, (key, expectation, actual) => fileError(path, key, expectation, actual)), path);
}
