import {EaseCurve} from "../../engine/animation/easeCurve";
import type {EaseCurveKey} from "../../engine/animation/easeCurve";
import {decodeEaseCurveKeysJson, encodeEaseCurveJson, isEaseCurveJson, easeCurveJsonOf, parseEaseCurveFile} from "../../engine/animation/easeCurveFile";
import {describeJson, isSceneJsonObject} from "../../engine/scene/sceneDocument";
import type {SceneJsonObject} from "../../engine/scene";
import type {EditorFieldValue} from "../editorProtocol";
import {CURVE_KEY_POINT_AXIS_SEPARATOR, CURVE_KEY_POINTS_SEPARATOR} from "../project/editorUiHooks";
import {assetPathOf} from "./fieldValueText";
import {jsonTextFormattedLike} from "./jsonTextFormat";
import {errorText} from "../../engine/debugging/errorText";

export const CURVE_START_TIME = 0;
export const CURVE_END_TIME = 1;
export const CURVE_START_VALUE = 0;
export const CURVE_END_VALUE = 1;
export const CURVE_GRAPH_PADDING_PX = 10;
export const VALUE_RANGE_MARGIN_FRACTION = 0.1;
export const RANGE_SAMPLE_COUNT = 64;
export const CURVE_PICK_RADIUS_PX = 8;
export const TANGENT_HANDLE_LENGTH_PX = 36;
export const MIN_KEY_TIME_GAP = 0.001;
export const MAX_TANGENT_SLOPE = 100;
export const PX_PER_CURVE_SAMPLE = 2;
export const MIN_CURVE_SAMPLES = 16;
export const LINEAR_PRESET_NAME = "Linear";
export const EASE_IN_PRESET_NAME = "Ease In";
export const EASE_OUT_PRESET_NAME = "Ease Out";
export const EASE_IN_OUT_PRESET_NAME = "Ease In-Out";

export interface CurveGraphPoint {
    readonly xPx: number;
    readonly yPx: number;
}

export interface CurveValueRange {
    readonly min: number;
    readonly max: number;
}

export interface CurveGraphGeometry {
    readonly widthPx: number;
    readonly heightPx: number;
    readonly paddingPx: number;
    readonly valueRange: CurveValueRange;
}

export type TangentSide = "in" | "out";

export type TangentLink = "linked" | "single";

export type CurveGraphHit =
    | {readonly kind: "key", readonly index: number}
    | {readonly kind: "tangent", readonly index: number, readonly side: TangentSide};

export interface CurveKeyAddition {
    readonly keys: readonly EaseCurveKey[];
    readonly index: number;
}

export interface CurvePreset {
    readonly name: string;
    readonly keys: readonly EaseCurveKey[];
}

export type CurveFieldReading =
    | {readonly kind: "empty"}
    | {readonly kind: "inline", readonly keys: readonly EaseCurveKey[]}
    | {readonly kind: "file", readonly path: string}
    | {readonly kind: "invalid", readonly problem: string};

export const LINKED_TANGENTS: TangentLink = "linked";
export const SINGLE_TANGENT: TangentLink = "single";

const TIME_SPAN = CURVE_END_TIME - CURVE_START_TIME;
const PADDED_SIDES = 2;
const MIN_PLOT_SIZE_PX = 1;
const MIN_HANDLE_TIME_SPAN = 1e-6;
const SLOPE_STEP_TIME = 1e-4;
const CENTRAL_DIFFERENCE_STEPS = 2;
const FIRST_KEY_INDEX = 0;
const MIN_KEY_COUNT = 1;
const NOT_FOUND = -1;
const LINEAR_TANGENT = 1;
const FLAT_TANGENT = 0;
const QUADRATIC_END_TANGENT = 2;
const OUT_SIDE_SIGN = 1;
const IN_SIDE_SIGN = -1;
const KEY_POINT_DECIMALS = 4;
const EMPTY_READING: CurveFieldReading = {kind: "empty"};

function clamp(value: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, value));
}

function smoothKey(time: number, value: number, tangent: number): EaseCurveKey {
    return {time, value, inTangent: tangent, outTangent: tangent};
}

export const CURVE_PRESETS: readonly CurvePreset[] = [
    {name: LINEAR_PRESET_NAME, keys: [smoothKey(CURVE_START_TIME, CURVE_START_VALUE, LINEAR_TANGENT), smoothKey(CURVE_END_TIME, CURVE_END_VALUE, LINEAR_TANGENT)]},
    {name: EASE_IN_PRESET_NAME, keys: [smoothKey(CURVE_START_TIME, CURVE_START_VALUE, FLAT_TANGENT), smoothKey(CURVE_END_TIME, CURVE_END_VALUE, QUADRATIC_END_TANGENT)]},
    {name: EASE_OUT_PRESET_NAME, keys: [smoothKey(CURVE_START_TIME, CURVE_START_VALUE, QUADRATIC_END_TANGENT), smoothKey(CURVE_END_TIME, CURVE_END_VALUE, FLAT_TANGENT)]},
    {name: EASE_IN_OUT_PRESET_NAME, keys: [smoothKey(CURVE_START_TIME, CURVE_START_VALUE, FLAT_TANGENT), smoothKey(CURVE_END_TIME, CURVE_END_VALUE, FLAT_TANGENT)]},
];

export function curvePreset(name: string): CurvePreset | undefined {
    return CURVE_PRESETS.find(preset => preset.name === name);
}

function sampleTime(index: number, sampleCount: number): number {
    return CURVE_START_TIME + TIME_SPAN * index / sampleCount;
}

export function sampledCurveValues(keys: readonly EaseCurveKey[], sampleCount: number): number[] {
    const curve = new EaseCurve(keys);
    return Array.from({length: sampleCount + 1}, (_, index) => curve.evaluate(sampleTime(index, sampleCount)));
}

export function curveValueRange(keys: readonly EaseCurveKey[]): CurveValueRange {
    let min = Math.min(CURVE_START_VALUE, CURVE_END_VALUE);
    let max = Math.max(CURVE_START_VALUE, CURVE_END_VALUE);
    for (const value of [...keys.map(key => key.value), ...sampledCurveValues(keys, RANGE_SAMPLE_COUNT)]) {
        min = Math.min(min, value);
        max = Math.max(max, value);
    }
    const margin = (max - min) * VALUE_RANGE_MARGIN_FRACTION;
    return {min: min - margin, max: max + margin};
}

export function curveGraphGeometry(keys: readonly EaseCurveKey[], widthPx: number, heightPx: number, paddingPx: number = CURVE_GRAPH_PADDING_PX): CurveGraphGeometry {
    return {widthPx, heightPx, paddingPx, valueRange: curveValueRange(keys)};
}

function plotWidthPx(geometry: CurveGraphGeometry): number {
    return Math.max(MIN_PLOT_SIZE_PX, geometry.widthPx - PADDED_SIDES * geometry.paddingPx);
}

function plotHeightPx(geometry: CurveGraphGeometry): number {
    return Math.max(MIN_PLOT_SIZE_PX, geometry.heightPx - PADDED_SIDES * geometry.paddingPx);
}

function valueSpanOf(geometry: CurveGraphGeometry): number {
    return geometry.valueRange.max - geometry.valueRange.min;
}

export function timeToXPx(geometry: CurveGraphGeometry, time: number): number {
    return geometry.paddingPx + (time - CURVE_START_TIME) / TIME_SPAN * plotWidthPx(geometry);
}

export function valueToYPx(geometry: CurveGraphGeometry, value: number): number {
    return geometry.paddingPx + (geometry.valueRange.max - value) / valueSpanOf(geometry) * plotHeightPx(geometry);
}

export function xPxToTime(geometry: CurveGraphGeometry, xPx: number): number {
    return CURVE_START_TIME + (xPx - geometry.paddingPx) / plotWidthPx(geometry) * TIME_SPAN;
}

export function yPxToValue(geometry: CurveGraphGeometry, yPx: number): number {
    return geometry.valueRange.max - (yPx - geometry.paddingPx) / plotHeightPx(geometry) * valueSpanOf(geometry);
}

export function curvePointPx(geometry: CurveGraphGeometry, time: number, value: number): CurveGraphPoint {
    return {xPx: timeToXPx(geometry, time), yPx: valueToYPx(geometry, value)};
}

export function keyPointPx(geometry: CurveGraphGeometry, key: EaseCurveKey): CurveGraphPoint {
    return curvePointPx(geometry, key.time, key.value);
}

export function tangentSidesOf(keyCount: number, index: number): TangentSide[] {
    const sides: TangentSide[] = [];
    if (index > FIRST_KEY_INDEX) sides.push("in");
    if (index < keyCount - 1) sides.push("out");
    return sides;
}

function tangentOf(key: EaseCurveKey, side: TangentSide): number {
    return side === "in" ? key.inTangent : key.outTangent;
}

export function tangentHandlePointPx(geometry: CurveGraphGeometry, key: EaseCurveKey, side: TangentSide): CurveGraphPoint {
    const origin = keyPointPx(geometry, key);
    const dxPx = plotWidthPx(geometry) / TIME_SPAN;
    const dyPx = -tangentOf(key, side) * plotHeightPx(geometry) / valueSpanOf(geometry);
    const lengthPx = Math.hypot(dxPx, dyPx);
    const reach = (side === "out" ? OUT_SIDE_SIGN : IN_SIDE_SIGN) * TANGENT_HANDLE_LENGTH_PX / lengthPx;
    return {xPx: origin.xPx + dxPx * reach, yPx: origin.yPx + dyPx * reach};
}

function distancePx(a: CurveGraphPoint, b: CurveGraphPoint): number {
    return Math.hypot(a.xPx - b.xPx, a.yPx - b.yPx);
}

export function hitTestCurveGraph(
    geometry: CurveGraphGeometry,
    keys: readonly EaseCurveKey[],
    selectedIndex: number | undefined,
    point: CurveGraphPoint,
    pickRadiusPx: number = CURVE_PICK_RADIUS_PX,
): CurveGraphHit | undefined {
    let hit: CurveGraphHit | undefined;
    let nearestPx = pickRadiusPx;
    const selected = selectedIndex === undefined ? undefined : keys[selectedIndex];
    if (selectedIndex !== undefined && selected !== undefined) {
        for (const side of tangentSidesOf(keys.length, selectedIndex)) {
            const awayPx = distancePx(tangentHandlePointPx(geometry, selected, side), point);
            if (awayPx > nearestPx) continue;
            hit = {kind: "tangent", index: selectedIndex, side};
            nearestPx = awayPx;
        }
        if (hit !== undefined) return hit;
    }
    for (let index = FIRST_KEY_INDEX; index < keys.length; index++) {
        const awayPx = distancePx(keyPointPx(geometry, keys[index]), point);
        if (awayPx > nearestPx) continue;
        hit = {kind: "key", index};
        nearestPx = awayPx;
    }
    return hit;
}

export function withKeyMoved(keys: readonly EaseCurveKey[], index: number, time: number, value: number): EaseCurveKey[] {
    const key = keys[index];
    if (key === undefined) return [...keys];
    const earliest = index === FIRST_KEY_INDEX ? CURVE_START_TIME : keys[index - 1].time + MIN_KEY_TIME_GAP;
    const latest = index === keys.length - 1 ? CURVE_END_TIME : keys[index + 1].time - MIN_KEY_TIME_GAP;
    const movedTime = earliest <= latest && Number.isFinite(time) ? clamp(time, earliest, latest) : key.time;
    const movedValue = Number.isFinite(value) ? value : key.value;
    return keys.map((existing, at) => at === index ? {...existing, time: movedTime, value: movedValue} : existing);
}

export function withTangentFromHandle(
    geometry: CurveGraphGeometry,
    keys: readonly EaseCurveKey[],
    index: number,
    side: TangentSide,
    handlePoint: CurveGraphPoint,
    link: TangentLink,
): EaseCurveKey[] {
    const key = keys[index];
    if (key === undefined) return [...keys];
    const time = xPxToTime(geometry, handlePoint.xPx);
    const value = yPxToValue(geometry, handlePoint.yPx);
    const timeSpan = side === "out" ? time - key.time : key.time - time;
    const valueSpan = side === "out" ? value - key.value : key.value - value;
    const slope = clamp(valueSpan / Math.max(timeSpan, MIN_HANDLE_TIME_SPAN), -MAX_TANGENT_SLOPE, MAX_TANGENT_SLOPE);
    if (!Number.isFinite(slope)) return [...keys];
    const tangents = link === LINKED_TANGENTS ? {inTangent: slope, outTangent: slope} : side === "in" ? {inTangent: slope} : {outTangent: slope};
    return keys.map((existing, at) => at === index ? {...existing, ...tangents} : existing);
}

export function curveSlopeAt(curve: EaseCurve, time: number): number {
    const rise = curve.evaluate(time + SLOPE_STEP_TIME) - curve.evaluate(time - SLOPE_STEP_TIME);
    return clamp(rise / (CENTRAL_DIFFERENCE_STEPS * SLOPE_STEP_TIME), -MAX_TANGENT_SLOPE, MAX_TANGENT_SLOPE);
}

export function withKeyAdded(keys: readonly EaseCurveKey[], time: number): CurveKeyAddition | undefined {
    if (keys.length < MIN_KEY_COUNT || !Number.isFinite(time)) return undefined;
    const addedTime = clamp(time, CURVE_START_TIME, CURVE_END_TIME);
    if (keys.some(key => Math.abs(key.time - addedTime) < MIN_KEY_TIME_GAP)) return undefined;
    const curve = new EaseCurve(keys);
    const slope = curveSlopeAt(curve, addedTime);
    const added: EaseCurveKey = {time: addedTime, value: curve.evaluate(addedTime), inTangent: slope, outTangent: slope};
    const later = keys.findIndex(key => key.time > addedTime);
    const index = later === NOT_FOUND ? keys.length : later;
    return {keys: [...keys.slice(0, index), added, ...keys.slice(index)], index};
}

export function withoutKey(keys: readonly EaseCurveKey[], index: number): EaseCurveKey[] | undefined {
    if (keys.length <= MIN_KEY_COUNT || index < FIRST_KEY_INDEX || index >= keys.length) return undefined;
    return keys.filter((_, at) => at !== index);
}

export function sameCurveKeys(a: readonly EaseCurveKey[], b: readonly EaseCurveKey[]): boolean {
    return a.length === b.length && a.every((key, index) => {
        const other = b[index];
        return key.time === other.time && key.value === other.value && key.inTangent === other.inTangent && key.outTangent === other.outTangent;
    });
}

export function curveSampleCount(geometry: CurveGraphGeometry): number {
    return Math.max(MIN_CURVE_SAMPLES, Math.ceil(plotWidthPx(geometry) / PX_PER_CURVE_SAMPLE));
}

export function curveSamplePointsPx(geometry: CurveGraphGeometry, keys: readonly EaseCurveKey[], sampleCount: number = curveSampleCount(geometry)): CurveGraphPoint[] {
    const curve = new EaseCurve(keys);
    return Array.from({length: sampleCount + 1}, (_, index) => {
        const time = sampleTime(index, sampleCount);
        return curvePointPx(geometry, time, curve.evaluate(time));
    });
}

function fractionText(px: number, sizePx: number): string {
    return (px / sizePx).toFixed(KEY_POINT_DECIMALS);
}

export function keyPointFractionsText(geometry: CurveGraphGeometry, keys: readonly EaseCurveKey[]): string {
    return keys.map(key => {
        const point = keyPointPx(geometry, key);
        return `${fractionText(point.xPx, geometry.widthPx)}${CURVE_KEY_POINT_AXIS_SEPARATOR}${fractionText(point.yPx, geometry.heightPx)}`;
    }).join(CURVE_KEY_POINTS_SEPARATOR);
}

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
