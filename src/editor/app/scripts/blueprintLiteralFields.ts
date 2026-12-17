import type {SceneJsonValue} from "@jsengine/engine/scene";
import type {EditorFieldDescription, EditorFieldValue} from "../../editorProtocol";
import {isBlueprintAssetType, isBlueprintValue, isBlueprintValueType} from "../../model/blueprints";
import type {BlueprintValue} from "../../model/blueprints";

export type BlueprintLiteral = SceneJsonValue | BlueprintValue;

const NOT_NULLABLE = false;
const PATH_KEY = "path";

export function literalFieldOf(key: string, type: string): EditorFieldDescription | undefined {
    switch (type) {
        case "number":
        case "integer":
            return {key, kind: type};
        case "boolean":
        case "vec2":
        case "vec3":
            return {key, kind: type};
        case "string":
            return {key, kind: "string", nullable: NOT_NULLABLE};
        default:
            return isBlueprintAssetType(type) ? {key, kind: "asset", assetType: type} : undefined;
    }
}

export function shownLiteralOf(type: string, valueOrNone: BlueprintLiteral | undefined): EditorFieldValue {
    if (valueOrNone === undefined) return null;
    if (Array.isArray(valueOrNone)) return [...valueOrNone];
    return isBlueprintAssetType(type) && typeof valueOrNone === "string" ? {[PATH_KEY]: valueOrNone} : valueOrNone as SceneJsonValue;
}

function pathOf(value: SceneJsonValue): SceneJsonValue {
    if (typeof value !== "object" || value === null || Array.isArray(value)) return value;
    return value[PATH_KEY] ?? null;
}

export function storedLiteralOf(type: string, valueOrNone: SceneJsonValue | undefined): SceneJsonValue | undefined {
    if (valueOrNone === undefined || !isBlueprintValueType(type)) return undefined;
    const value = isBlueprintAssetType(type) ? pathOf(valueOrNone) : valueOrNone;
    if (!isBlueprintValue(type, value)) return undefined;
    return value;
}
