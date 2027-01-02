import {isSceneJsonObject} from "../../engine/scene";
import type {SceneJsonObject, SceneJsonValue} from "../../engine/scene";
import {jsonText, textNode} from "./textTree";
import type {TextNode} from "./textTree";

const MAX_INLINE_JSON_LENGTH = 60;
const NAMING_KEYS: readonly string[] = ["id", "name", "label", "type", "path"];
const MAX_COLLAPSED_NAME_LENGTH = 40;

function isScalar(value: SceneJsonValue): boolean {
    return value === null || typeof value !== "object";
}

function isInline(value: SceneJsonValue): boolean {
    if (isScalar(value) || jsonText(value).length <= MAX_INLINE_JSON_LENGTH) return true;
    return Array.isArray(value) && value.every(isScalar);
}

export function inlineValueText(label: string, value: SceneJsonValue): string {
    return `${label}: ${jsonText(value)}`;
}

export function jsonValueChildren(value: SceneJsonValue): TextNode[] {
    if (Array.isArray(value)) return value.map((item, index) => jsonValueNode(String(index), item));
    if (isSceneJsonObject(value)) return Object.entries(value).map(([key, child]) => jsonValueNode(key, child));
    return [];
}

function nameIn(value: SceneJsonObject): string | undefined {
    return NAMING_KEYS.map(key => value[key]).find((name): name is string => typeof name === "string" && name.length <= MAX_COLLAPSED_NAME_LENGTH);
}

export function jsonValueNode(label: string, value: SceneJsonValue): TextNode {
    if (isInline(value)) return textNode(inlineValueText(label, value));
    const node = textNode(label, jsonValueChildren(value));
    const name = isSceneJsonObject(value) ? nameIn(value) : undefined;
    return name === undefined ? node : {...node, collapsedText: `${label} ${name}`};
}
