import {isSceneJsonObject} from "../../engine/scene";
import type {DataAssetDocument, SceneJsonValue} from "../../engine/scene";
import {usageError} from "../cliArguments";
import {fieldAtPath, fieldPathText, listRangeOf} from "./fieldPath";
import type {FieldPath} from "./fieldPath";
import {jsonValueChildren, jsonValueNode} from "./jsonValueTree";
import {textNode} from "./textTree";
import type {Inspection, TextNode} from "./textTree";

interface FoundField {
    readonly field: string;
    readonly value: SceneJsonValue;
}

const LAST = -1;

export function fieldValueNode(label: string, path: FieldPath, value: SceneJsonValue): TextNode {
    const range = listRangeOf(path.at(LAST));
    if (range === undefined || !Array.isArray(value)) return jsonValueNode(label, value);
    return textNode(label, value.map((item, index) => jsonValueNode(String(range.first + index), item)));
}

export function inspectDataAsset(document: DataAssetDocument, projectPath: string, fieldPath: FieldPath): Inspection {
    const {type, fields} = document;
    if (fieldPath.length === 0) return {json: {path: projectPath, type, value: fields}, nodes: [textNode(type, jsonValueChildren(fields))]};
    const field = fieldPathText(fieldPath);
    const {value} = fieldAtPath(fields, fieldPath, projectPath);
    return {json: {path: projectPath, type, field, value}, nodes: [fieldValueNode(field, fieldPath, value)]};
}

function childEntries(value: SceneJsonValue): readonly (readonly [key: string, child: SceneJsonValue])[] {
    if (Array.isArray(value)) return value.map((item, index) => [String(index), item]);
    return isSceneJsonObject(value) ? Object.entries(value) : [];
}

function fieldsWith(lowerText: string, path: FieldPath, value: SceneJsonValue): FoundField[] {
    return childEntries(value).flatMap(([key, child]) => {
        const childPath = [...path, key], field = fieldPathText(childPath);
        const isFound = field.toLowerCase().includes(lowerText) || (typeof child === "string" && child.toLowerCase().includes(lowerText));
        return isFound ? [{field, value: child}] : fieldsWith(lowerText, childPath, child);
    });
}

export function findInDataAsset({type, fields}: DataAssetDocument, projectPath: string, text: string): Inspection {
    const found = fieldsWith(text.toLowerCase(), [], fields);
    if (found.length === 0) throw usageError(`${projectPath} has no field or text value with "${text}"; its fields: jsengine inspect asset ${projectPath}`);
    return {json: {path: projectPath, type, found}, nodes: found.map(({field, value}) => jsonValueNode(field, value))};
}
