import type {EaseCurve} from "../../animation/easeCurve";
import type {TextColor} from "../../rendering/textColor";
import type {UiLines} from "../lines/uiLines";
import {CURVE_GRAPH_PADDING_COLUMNS, CURVE_GRAPH_PADDING_ROWS, curveGraphPoint, curveKeyPoint, curveSamplePoints, tangentHandlePoint} from "./curveGraphGeometry";
import type {CurveGraphGeometry, CurveGraphPoint} from "./curveGraphGeometry";
import {CURVE_END_TIME, CURVE_END_VALUE, CURVE_START_TIME, CURVE_START_VALUE, tangentSidesOf} from "./curveKeys";
import type {UiCurveGraph} from "./uiCurveGraph";

type DrawnCurve = Pick<EaseCurve, "keys" | "evaluate">;

type CurveGraphColors = Pick<UiCurveGraph, "curveColor" | "disabledColor" | "guideColor" | "keyColor" | "selectedKeyColor" | "handleColor">;

const CURVE_THICKNESS = 2;
const KEY_THICKNESS = 8;
const HANDLE_THICKNESS = 6;
const GUIDE_VALUES: readonly number[] = [CURVE_START_VALUE, CURVE_END_VALUE];
const GUIDE_TIMES: readonly number[] = [CURVE_START_TIME, CURVE_END_TIME];

function drawMarker(lines: UiLines, at: CurveGraphPoint, color: TextColor, thickness: number): void {
    lines.line(at.x, at.y, at.x, at.y, color, thickness);
}

function drawGuides(lines: UiLines, geometry: CurveGraphGeometry, color: TextColor): void {
    const right = geometry.widthUnits - CURVE_GRAPH_PADDING_COLUMNS, bottom = geometry.heightUnits - CURVE_GRAPH_PADDING_ROWS;
    for (const value of GUIDE_VALUES) {
        const {y} = curveGraphPoint(geometry, CURVE_START_TIME, value);
        lines.line(CURVE_GRAPH_PADDING_COLUMNS, y, right, y, color);
    }
    for (const time of GUIDE_TIMES) {
        const {x} = curveGraphPoint(geometry, time, CURVE_START_VALUE);
        lines.line(x, CURVE_GRAPH_PADDING_ROWS, x, bottom, color);
    }
}

function drawHandles(lines: UiLines, geometry: CurveGraphGeometry, curve: DrawnCurve, selectedKey: number, color: TextColor): void {
    const key = curve.keys[selectedKey];
    if (key === undefined) return;
    const origin = curveKeyPoint(geometry, key);
    for (const side of tangentSidesOf(curve.keys.length, selectedKey)) {
        const handle = tangentHandlePoint(geometry, key, side);
        lines.line(origin.x, origin.y, handle.x, handle.y, color);
        drawMarker(lines, handle, color, HANDLE_THICKNESS);
    }
}

export function drawCurveGraph(lines: UiLines, colors: CurveGraphColors, curve: DrawnCurve, geometry: CurveGraphGeometry, selectedKey: number, disabled: boolean): void {
    drawGuides(lines, geometry, colors.guideColor);
    const samples = curveSamplePoints(geometry, curve);
    lines.polyline(samples.map(point => point.x), samples.map(point => point.y), disabled ? colors.disabledColor : colors.curveColor, CURVE_THICKNESS);
    if (!disabled) drawHandles(lines, geometry, curve, selectedKey, colors.handleColor);
    curve.keys.forEach((key, index) => {
        const color = disabled ? colors.disabledColor : index === selectedKey ? colors.selectedKeyColor : colors.keyColor;
        drawMarker(lines, curveKeyPoint(geometry, key), color, KEY_THICKNESS);
    });
}
