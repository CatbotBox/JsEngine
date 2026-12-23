import {EaseCurve} from "../../animation/easeCurve";
import type {EaseCurveKey} from "../../animation/easeCurve";

export const CURVE_START_TIME = 0;
export const CURVE_END_TIME = 1;
export const CURVE_START_VALUE = 0;
export const CURVE_END_VALUE = 1;
export const MIN_KEY_TIME_GAP = 0.001;
export const MAX_TANGENT_SLOPE = 100;

export type CurveTangentSide = "in" | "out";

export type CurveTangentLink = "linked" | "single";

export interface CurveKeyAddition {
    readonly keys: readonly EaseCurveKey[];
    readonly index: number;
}

export interface CurvePreset {
    readonly name: string;
    readonly keys: readonly EaseCurveKey[];
}

const SLOPE_STEP_TIME = 1e-4;
const CENTRAL_DIFFERENCE_STEPS = 2;
const FIRST_KEY = 0;
const MIN_KEY_COUNT = 1;
const NOT_FOUND = -1;
const LINEAR_TANGENT = 1;
const FLAT_TANGENT = 0;
const QUADRATIC_END_TANGENT = 2;

function clamp(value: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, value));
}

function clampedSlope(slope: number): number {
    return clamp(slope, -MAX_TANGENT_SLOPE, MAX_TANGENT_SLOPE);
}

function smoothKey(time: number, value: number, tangent: number): EaseCurveKey {
    return {time, value, inTangent: tangent, outTangent: tangent};
}

function presetFrom(name: string, startTangent: number, endTangent: number): CurvePreset {
    return {name, keys: [smoothKey(CURVE_START_TIME, CURVE_START_VALUE, startTangent), smoothKey(CURVE_END_TIME, CURVE_END_VALUE, endTangent)]};
}

export const CURVE_PRESETS: readonly CurvePreset[] = [
    presetFrom("Linear", LINEAR_TANGENT, LINEAR_TANGENT),
    presetFrom("Ease In", FLAT_TANGENT, QUADRATIC_END_TANGENT),
    presetFrom("Ease Out", QUADRATIC_END_TANGENT, FLAT_TANGENT),
    presetFrom("Ease In-Out", FLAT_TANGENT, FLAT_TANGENT),
];

export function sameCurveKeys(a: readonly EaseCurveKey[], b: readonly EaseCurveKey[]): boolean {
    return a.length === b.length && a.every((key, index) => {
        const other = b[index];
        return key.time === other.time && key.value === other.value && key.inTangent === other.inTangent && key.outTangent === other.outTangent;
    });
}

export function tangentSidesOf(keyCount: number, index: number): CurveTangentSide[] {
    const sides: CurveTangentSide[] = [];
    if (index > FIRST_KEY) sides.push("in");
    if (index < keyCount - 1) sides.push("out");
    return sides;
}

export function tangentOf(key: EaseCurveKey, side: CurveTangentSide): number {
    return side === "in" ? key.inTangent : key.outTangent;
}

export function withKeyMoved(keys: readonly EaseCurveKey[], index: number, time: number, value: number): readonly EaseCurveKey[] {
    const key = keys[index];
    if (key === undefined) return keys;
    const earliest = index === FIRST_KEY ? CURVE_START_TIME : keys[index - 1].time + MIN_KEY_TIME_GAP;
    const latest = index === keys.length - 1 ? CURVE_END_TIME : keys[index + 1].time - MIN_KEY_TIME_GAP;
    const movedTime = earliest <= latest && Number.isFinite(time) ? clamp(time, earliest, latest) : key.time;
    const movedValue = Number.isFinite(value) ? value : key.value;
    return keys.map((existing, at) => at === index ? {...existing, time: movedTime, value: movedValue} : existing);
}

export function withTangent(keys: readonly EaseCurveKey[], index: number, side: CurveTangentSide, slope: number, link: CurveTangentLink): readonly EaseCurveKey[] {
    if (keys[index] === undefined || Number.isNaN(slope)) return keys;
    const tangent = clampedSlope(slope);
    const tangents = link === "linked" ? {inTangent: tangent, outTangent: tangent} : side === "in" ? {inTangent: tangent} : {outTangent: tangent};
    return keys.map((existing, at) => at === index ? {...existing, ...tangents} : existing);
}

export function curveSlopeAt(curve: EaseCurve, time: number): number {
    const rise = curve.evaluate(time + SLOPE_STEP_TIME) - curve.evaluate(time - SLOPE_STEP_TIME);
    return clampedSlope(rise / (CENTRAL_DIFFERENCE_STEPS * SLOPE_STEP_TIME));
}

export function withKeyAdded(keys: readonly EaseCurveKey[], time: number): CurveKeyAddition | undefined {
    if (keys.length < MIN_KEY_COUNT || !Number.isFinite(time)) return undefined;
    const addedTime = clamp(time, CURVE_START_TIME, CURVE_END_TIME);
    if (keys.some(key => Math.abs(key.time - addedTime) < MIN_KEY_TIME_GAP)) return undefined;
    const curve = new EaseCurve(keys);
    const added = smoothKey(addedTime, curve.evaluate(addedTime), curveSlopeAt(curve, addedTime));
    const later = keys.findIndex(key => key.time > addedTime);
    const index = later === NOT_FOUND ? keys.length : later;
    return {keys: [...keys.slice(0, index), added, ...keys.slice(index)], index};
}

export function withoutKey(keys: readonly EaseCurveKey[], index: number): readonly EaseCurveKey[] | undefined {
    if (keys.length <= MIN_KEY_COUNT || keys[index] === undefined) return undefined;
    return keys.filter((_, at) => at !== index);
}
