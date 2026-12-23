import {EaseCurve} from "../../engine/animation/easeCurve";
import type {EaseCurveKey} from "../../engine/animation/easeCurve";
import {decodeEaseCurveKeysJson, encodeEaseCurveJson, isEaseCurveJson, easeCurveJsonOf, parseEaseCurveFile} from "../../engine/animation/easeCurveFile";
import {describeJson, isSceneJsonObject} from "../../engine/scene/sceneDocument";
import type {SceneJsonObject} from "../../engine/scene";
import type {EditorFieldValue} from "../editorProtocol";
import {assetPathOf} from "./fieldValueText";
import {jsonTextFormattedLike} from "./jsonTextFormat";
import {errorText} from "../../engine/debugging/errorText";

export type CurveFieldReading =
    | {readonly kind: "empty"}
    | {readonly kind: "inline", readonly keys: readonly EaseCurveKey[]}
    | {readonly kind: "file", readonly path: string}
    | {readonly kind: "invalid", readonly problem: string};

const EMPTY_READING: CurveFieldReading = {kind: "empty"};

export function inlineCurveValue(keys: readonly EaseCurveKey[]): SceneJsonObject {
    return encodeEaseCurveJson(new EaseCurve(keys));
}

function keyProblem(key: string, expectation: string, actual: unknown): Error {
    return new Error(`${key} must be ${expectation}, got ${describeJson(actual)}`);
}

export function readCurveFieldValue(value: EditorFieldValue): CurveFieldReading {
    if (value === null) return EMPTY_READING;
    const path = assetPathOf(value);
    if (path !== undefined) return {kind: "file", path};
    if (!isSceneJsonObject(value) || !isEaseCurveJson(value)) return {kind: "invalid", problem: `not an ease curve: ${describeJson(value)}`};
    try {
        return {kind: "inline", keys: decodeEaseCurveKeysJson(value, keyProblem)};
    } catch (error) {
        return {kind: "invalid", problem: errorText(error)};
    }
}

export function curveFileKeys(text: string, path?: string): readonly EaseCurveKey[] {
    return parseEaseCurveFile(text, path).keys;
}

export function curveFileTextWithKeys(text: string, keys: readonly EaseCurveKey[], path?: string): string {
    const document = easeCurveJsonOf(text, path);
    return jsonTextFormattedLike(text, {...document, ...inlineCurveValue(keys)});
}
