import {isSceneJsonObject} from "../../engine/scene";
import type {SceneJsonValue} from "../../engine/scene";
import {jsonText, textNode} from "./textTree";
import type {TextNode} from "./textTree";

const MAX_INLINE_JSON_LENGTH = 60;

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

export function jsonValueNode(label: string, value: SceneJsonValue): TextNode {
    if (isInline(value)) return textNode(inlineValueText(label, value));
    return textNode(label, jsonValueChildren(value));
}
