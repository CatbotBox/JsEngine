import {isSceneJsonObject} from "../../engine/scene";
import type {SceneJsonValue} from "../../engine/scene";
import {usageError} from "../cliArguments";
import {closeMatchHint} from "./closeMatchHint";

export type FieldPathSegment = string | number;

export type FieldPath = readonly FieldPathSegment[];

export interface FieldAtPath {
    readonly path: FieldPath;
    readonly value: SceneJsonValue;
}

const SEGMENT_SEPARATOR = ".";
const LIST_INDEX = /^\d+$/;
const FIRST_INDEX = 0;

export const WHOLE_VALUE: FieldPath = [];

export function parseFieldPath(text: string): FieldPath {
    const segments = text.split(SEGMENT_SEPARATOR);
    if (segments.some(segment => segment.length === 0)) {
        throw usageError(`"${text}" is not a field path; name fields with dots and list items by index, e.g. waves.enemies.0.prefab`);
    }
    return segments.map(segment => LIST_INDEX.test(segment) ? Number(segment) : segment);
}

export function fieldPathText(path: FieldPath): string {
    return path.join(SEGMENT_SEPARATOR);
}

function childOf(value: SceneJsonValue, segment: FieldPathSegment, parentLabel: string): SceneJsonValue {
    if (Array.isArray(value)) {
        if (typeof segment !== "number") throw usageError(`${parentLabel} is a list; name an item by index from ${FIRST_INDEX} to ${value.length - 1}, not "${segment}"`);
        if (segment >= value.length) throw usageError(`${parentLabel} has ${value.length} item(s); ${segment} is past the end`);
        return value[segment];
    }
    if (!isSceneJsonObject(value)) throw usageError(`${parentLabel} is ${JSON.stringify(value)}, which has no field "${segment}"`);
    const key = String(segment);
    const child = value[key];
    if (child === undefined) throw usageError(`${parentLabel} has no field "${key}"${closeMatchHint(key, Object.keys(value))}`);
    return child;
}

export function fieldAtPath(root: SceneJsonValue, path: FieldPath, rootLabel: string): FieldAtPath {
    let value = root;
    path.forEach((segment, index) => {
        const parentLabel = index === FIRST_INDEX ? rootLabel : `${rootLabel} ${fieldPathText(path.slice(FIRST_INDEX, index))}`;
        value = childOf(value, segment, parentLabel);
    });
    return {path, value};
}
