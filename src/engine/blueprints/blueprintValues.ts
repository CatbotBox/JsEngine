import {AUDIO_CLIP_ASSET_TYPE_NAME} from "../audio/audioClip";
import {EASE_CURVE_ASSET_TYPE_NAME} from "../animation/easeCurveAssetType";
import {PREFAB_ASSET_TYPE_NAME} from "../scene/fieldSchema";

export type BlueprintAssetType = typeof PREFAB_ASSET_TYPE_NAME | typeof AUDIO_CLIP_ASSET_TYPE_NAME | typeof EASE_CURVE_ASSET_TYPE_NAME;

export type BlueprintValueType = "number" | "integer" | "boolean" | "string" | "vec2" | "vec3" | "entity" | BlueprintAssetType;

export type BlueprintValue = number | boolean | string | readonly number[] | null;

export const BLUEPRINT_ASSET_TYPES: readonly BlueprintAssetType[] = [PREFAB_ASSET_TYPE_NAME, AUDIO_CLIP_ASSET_TYPE_NAME, EASE_CURVE_ASSET_TYPE_NAME];
export const BLUEPRINT_VALUE_TYPES: readonly BlueprintValueType[] = ["number", "integer", "boolean", "string", "vec2", "vec3", "entity", ...BLUEPRINT_ASSET_TYPES];

const VEC2_LENGTH = 2;
const VEC3_LENGTH = 3;
const ZERO = 0;

function isFiniteNumber(value: unknown): value is number {
    return typeof value === "number" && Number.isFinite(value);
}

function isFiniteNumbers(value: unknown, length: number): value is readonly number[] {
    return Array.isArray(value) && value.length === length && value.every(isFiniteNumber);
}

export function isBlueprintValueType(value: unknown): value is BlueprintValueType {
    return typeof value === "string" && (BLUEPRINT_VALUE_TYPES as readonly string[]).includes(value);
}

export function isBlueprintAssetType(type: string): type is BlueprintAssetType {
    return (BLUEPRINT_ASSET_TYPES as readonly string[]).includes(type);
}

export function isAssetPath(value: unknown): value is string {
    return typeof value === "string" && value.length > 0;
}

export function isBlueprintValue(type: BlueprintValueType, value: unknown): value is BlueprintValue {
    switch (type) {
        case "number":
            return isFiniteNumber(value);
        case "integer":
            return typeof value === "number" && Number.isSafeInteger(value);
        case "boolean":
            return typeof value === "boolean";
        case "string":
            return typeof value === "string";
        case "vec2":
            return isFiniteNumbers(value, VEC2_LENGTH);
        case "vec3":
            return isFiniteNumbers(value, VEC3_LENGTH);
        case "entity":
            return value === null;
        default:
            return value === null || isAssetPath(value);
    }
}

export function blueprintValueExpectation(type: BlueprintValueType): string {
    switch (type) {
        case "number":
            return "a finite number";
        case "integer":
            return "a whole number";
        case "boolean":
            return "true or false";
        case "string":
            return "a string";
        case "vec2":
            return "[x, y] as finite numbers";
        case "vec3":
            return "[x, y, z] as finite numbers";
        case "entity":
            return "null; each instance names its entity";
        default:
            return `a ${type} file path relative to the project, or null`;
    }
}

export function defaultBlueprintValue(type: BlueprintValueType): BlueprintValue {
    switch (type) {
        case "number":
        case "integer":
            return ZERO;
        case "boolean":
            return false;
        case "string":
            return "";
        case "vec2":
            return [ZERO, ZERO];
        case "vec3":
            return [ZERO, ZERO, ZERO];
        default:
            return null;
    }
}
