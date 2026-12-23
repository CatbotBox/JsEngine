import {EaseCurve} from "../../animation/easeCurve";
import type {EaseCurveKey} from "../../animation/easeCurve";
import {SCREEN_UNIT_HEIGHT_PER_WIDTH} from "../../rendering/screenUnits";
import {CURVE_END_TIME, CURVE_END_VALUE, CURVE_START_TIME, CURVE_START_VALUE, tangentOf, tangentSidesOf} from "./curveKeys";
import type {CurveTangentSide} from "./curveKeys";

export interface CurveGraphPoint {
    readonly x: number;
    readonly y: number;
}

export interface CurveValueRange {
    readonly min: number;
    readonly max: number;
}

export interface CurveGraphGeometry {
    readonly widthUnits: number;
    readonly heightUnits: number;
    readonly valueRange: CurveValueRange;
}

export type CurveGraphHit =
    | {readonly kind: "key", readonly index: number}
    | {readonly kind: "tangent", readonly index: number, readonly side: CurveTangentSide};

export const CURVE_GRAPH_PADDING_COLUMNS = 1;
export const CURVE_GRAPH_PADDING_ROWS = 0.5;
export const VALUE_RANGE_MARGIN_SHARE = 0.1;
export const CURVE_PICK_RADIUS_COLUMNS = 1.2;
export const TANGENT_HANDLE_COLUMNS = 4;

const RANGE_SAMPLE_COUNT = 64;
const SAMPLES_PER_COLUMN = 4;
const MIN_CURVE_SAMPLES = 16;
const PADDED_SIDES = 2;
const MIN_PLOT_UNITS = 0.01;
const MIN_HANDLE_TIME_SPAN = 1e-6;
const TIME_SPAN = CURVE_END_TIME - CURVE_START_TIME;
const OUT_SIDE_SIGN = 1;
const IN_SIDE_SIGN = -1;

function sampleTime(index: number, sampleCount: number): number {
    return CURVE_START_TIME + TIME_SPAN * index / sampleCount;
}

export function curveValueRange(keys: readonly EaseCurveKey[]): CurveValueRange {
    const curve = new EaseCurve(keys);
    let min = Math.min(CURVE_START_VALUE, CURVE_END_VALUE), max = Math.max(CURVE_START_VALUE, CURVE_END_VALUE);
    const include = (value: number): void => {
        min = Math.min(min, value);
        max = Math.max(max, value);
    };
    for (const key of keys) include(key.value);
    for (let index = 0; index <= RANGE_SAMPLE_COUNT; index++) include(curve.evaluate(sampleTime(index, RANGE_SAMPLE_COUNT)));
    const margin = (max - min) * VALUE_RANGE_MARGIN_SHARE;
    return {min: min - margin, max: max + margin};
}

function plotColumns(geometry: CurveGraphGeometry): number {
    return Math.max(MIN_PLOT_UNITS, geometry.widthUnits - PADDED_SIDES * CURVE_GRAPH_PADDING_COLUMNS);
}

function plotRows(geometry: CurveGraphGeometry): number {
    return Math.max(MIN_PLOT_UNITS, geometry.heightUnits - PADDED_SIDES * CURVE_GRAPH_PADDING_ROWS);
}

function valueSpanOf(geometry: CurveGraphGeometry): number {
    return geometry.valueRange.max - geometry.valueRange.min;
}

export function curveTimeAt(geometry: CurveGraphGeometry, x: number): number {
    return CURVE_START_TIME + (x - CURVE_GRAPH_PADDING_COLUMNS) / plotColumns(geometry) * TIME_SPAN;
}

export function curveValueAt(geometry: CurveGraphGeometry, y: number): number {
    return geometry.valueRange.max - (y - CURVE_GRAPH_PADDING_ROWS) / plotRows(geometry) * valueSpanOf(geometry);
}

export function curveGraphPoint(geometry: CurveGraphGeometry, time: number, value: number): CurveGraphPoint {
    return {
        x: CURVE_GRAPH_PADDING_COLUMNS + (time - CURVE_START_TIME) / TIME_SPAN * plotColumns(geometry),
        y: CURVE_GRAPH_PADDING_ROWS + (geometry.valueRange.max - value) / valueSpanOf(geometry) * plotRows(geometry),
    };
}

export function curveKeyPoint(geometry: CurveGraphGeometry, key: EaseCurveKey): CurveGraphPoint {
    return curveGraphPoint(geometry, key.time, key.value);
}

export function tangentHandlePoint(geometry: CurveGraphGeometry, key: EaseCurveKey, side: CurveTangentSide): CurveGraphPoint {
    const origin = curveKeyPoint(geometry, key);
    const columnsPerTime = plotColumns(geometry) / TIME_SPAN;
    const rowsPerTime = -tangentOf(key, side) * plotRows(geometry) / valueSpanOf(geometry);
    const lengthColumns = Math.hypot(columnsPerTime, rowsPerTime * SCREEN_UNIT_HEIGHT_PER_WIDTH);
    const reach = (side === "out" ? OUT_SIDE_SIGN : IN_SIDE_SIGN) * TANGENT_HANDLE_COLUMNS / lengthColumns;
    return {x: origin.x + columnsPerTime * reach, y: origin.y + rowsPerTime * reach};
}

export function slopeTowards(geometry: CurveGraphGeometry, key: EaseCurveKey, side: CurveTangentSide, point: CurveGraphPoint): number {
    const time = curveTimeAt(geometry, point.x), value = curveValueAt(geometry, point.y);
    const timeSpan = side === "out" ? time - key.time : key.time - time;
    const valueSpan = side === "out" ? value - key.value : key.value - value;
    return valueSpan / Math.max(timeSpan, MIN_HANDLE_TIME_SPAN);
}

export function curveGraphDistance(a: CurveGraphPoint, b: CurveGraphPoint): number {
    return Math.hypot(a.x - b.x, (a.y - b.y) * SCREEN_UNIT_HEIGHT_PER_WIDTH);
}

export function curveGraphHitAt(geometry: CurveGraphGeometry, keys: readonly EaseCurveKey[], selectedKey: number, point: CurveGraphPoint): CurveGraphHit | undefined {
    let hit: CurveGraphHit | undefined, nearest = CURVE_PICK_RADIUS_COLUMNS;
    const selected = keys[selectedKey];
    if (selected !== undefined) {
        for (const side of tangentSidesOf(keys.length, selectedKey)) {
            const away = curveGraphDistance(tangentHandlePoint(geometry, selected, side), point);
            if (away > nearest) continue;
            hit = {kind: "tangent", index: selectedKey, side};
            nearest = away;
        }
        if (hit !== undefined) return hit;
    }
    keys.forEach((key, index) => {
        const away = curveGraphDistance(curveKeyPoint(geometry, key), point);
        if (away > nearest) return;
        hit = {kind: "key", index};
        nearest = away;
    });
    return hit;
}

export function curveSamplePoints(geometry: CurveGraphGeometry, curve: Pick<EaseCurve, "evaluate">): CurveGraphPoint[] {
    const sampleCount = Math.max(MIN_CURVE_SAMPLES, Math.ceil(plotColumns(geometry) * SAMPLES_PER_COLUMN));
    return Array.from({length: sampleCount + 1}, (_, index) => {
        const time = sampleTime(index, sampleCount);
        return curveGraphPoint(geometry, time, curve.evaluate(time));
    });
}
