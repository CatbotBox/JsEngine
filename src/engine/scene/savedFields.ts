import type {FieldSchema, FieldType} from "./fieldSchema";
import {encodeFieldValue} from "./fieldValueCodec";
import type {FieldEncodeContext} from "./fieldValueCodec";
import {isSceneJsonObject} from "./sceneDocument";
import type {SceneFieldValues, SceneJsonValue} from "./sceneDocument";

function isDefaultAsset(type: FieldType, json: SceneJsonValue): boolean {
    return type.kind === "asset" && type.defaultPath !== undefined && isSceneJsonObject(json) && json.path === type.defaultPath;
}

function savedJson(type: FieldType, json: SceneJsonValue): SceneJsonValue {
    if (type.kind === "list") return Array.isArray(json) ? json.map(element => savedJson(type.element, element)) : json;
    return type.kind === "struct" && isSceneJsonObject(json) ? savedFieldJson(type.fields, json) : json;
}

export function savedFieldJson(fields: readonly FieldSchema[], json: SceneFieldValues): SceneFieldValues {
    const saved: SceneFieldValues = {};
    for (const field of fields) {
        const value = json[field.key];
        if (value !== undefined && !isDefaultAsset(field, value)) saved[field.key] = savedJson(field, value);
    }
    return saved;
}

export function encodeSavedFields(fields: readonly FieldSchema[], target: object, context: FieldEncodeContext, path: string): SceneFieldValues {
    const values = target as Record<string, unknown>;
    const encoded: SceneFieldValues = {};
    for (const field of fields) encoded[field.key] = encodeFieldValue(field, values[field.key], context, `${path}.${field.key}`);
    return savedFieldJson(fields, encoded);
}
