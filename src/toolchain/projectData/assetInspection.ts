import type {DataAssetDocument} from "../../engine/scene";
import {fieldAtPath, fieldPathText} from "./fieldPath";
import type {FieldPath} from "./fieldPath";
import {jsonValueChildren, jsonValueNode} from "./jsonValueTree";
import {textNode} from "./textTree";
import type {Inspection} from "./textTree";

export function inspectDataAsset(document: DataAssetDocument, projectPath: string, fieldPath: FieldPath): Inspection {
    const {type, fields} = document;
    if (fieldPath.length === 0) return {json: {path: projectPath, type, value: fields}, nodes: [textNode(type, jsonValueChildren(fields))]};
    const field = fieldPathText(fieldPath);
    const {value} = fieldAtPath(fields, fieldPath, projectPath);
    return {json: {path: projectPath, type, field, value}, nodes: [jsonValueNode(field, value)]};
}
