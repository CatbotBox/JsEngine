import {isSceneJsonObject} from "../../engine/scene";
import type {FieldType, SceneJsonObject, SceneJsonValue} from "../../engine/scene";
import {usageError} from "../cliArguments";
import {validNamesHint} from "./closeMatchHint";
import {fieldAtPath, fieldPathText} from "./fieldPath";
import type {FieldPath} from "./fieldPath";

const FIRST_INDEX = 0;
const TEXT_LINE: FieldType = {kind: "string", nullable: false};

function subPathLabel(rootLabel: string, path: FieldPath, length: number): string {
    return length === FIRST_INDEX ? rootLabel : `${rootLabel}.${fieldPathText(path.slice(FIRST_INDEX, length))}`;
}

export function fieldTypeAt(type: FieldType, path: FieldPath, rootLabel: string): FieldType {
    let current = type;
    path.forEach((segment, index) => {
        const label = subPathLabel(rootLabel, path, index);
        if (current.kind === "list") {
            if (typeof segment !== "number") throw usageError(`${label} is a list; name an item by index, not "${segment}"`);
            current = current.element;
            return;
        }
        if (current.kind === "textLines" && typeof segment === "number") {
            current = TEXT_LINE;
            return;
        }
        if (current.kind === "struct") {
            const key = String(segment);
            const member = current.fields.find(field => field.key === key);
            if (member === undefined) throw usageError(`${label} has no field "${key}"${validNamesHint(key, current.fields.map(field => field.key))}`);
            current = member;
            return;
        }
        throw usageError(`${label} is a ${current.kind}, which has no field "${segment}"`);
    });
    return current;
}

function withChild(container: SceneJsonValue, segment: string | number, child: SceneJsonValue, label: string): SceneJsonValue {
    if (Array.isArray(container)) {
        if (typeof segment !== "number" || segment >= container.length) throw usageError(`${label} has ${container.length} item(s); ${segment} is not one of them`);
        return container.map((item, index) => index === segment ? child : item);
    }
    if (!isSceneJsonObject(container)) throw usageError(`${label} is ${JSON.stringify(container)}, which has no field "${segment}"`);
    const replaced: SceneJsonObject = {...container};
    replaced[String(segment)] = child;
    return replaced;
}

export type FieldPathLabel = (pathSoFar: FieldPath) => string;

export function labelUnder(rootLabel: string): FieldPathLabel {
    return pathSoFar => pathSoFar.length === FIRST_INDEX ? rootLabel : `${rootLabel} ${fieldPathText(pathSoFar)}`;
}

function replaced(root: SceneJsonValue, path: FieldPath, value: SceneJsonValue, labelOf: FieldPathLabel, depth: number): SceneJsonValue {
    if (depth === path.length) return value;
    const segment = path[depth];
    const label = labelOf(path.slice(FIRST_INDEX, depth));
    const next = depth + 1;
    const child = next === path.length ? null : fieldAtPath(root, [segment], label).value;
    return withChild(root, segment, replaced(child, path, value, labelOf, next), label);
}

export function withValueAt(root: SceneJsonValue, path: FieldPath, value: SceneJsonValue, labelOf: FieldPathLabel): SceneJsonValue {
    return replaced(root, path, value, labelOf, FIRST_INDEX);
}

export function valueAtOrNone(root: SceneJsonValue, path: FieldPath): SceneJsonValue | undefined {
    let current: SceneJsonValue | undefined = root;
    for (const segment of path) {
        if (Array.isArray(current) && typeof segment === "number") current = current[segment];
        else if (isSceneJsonObject(current)) current = current[String(segment)];
        else return undefined;
    }
    return current;
}
