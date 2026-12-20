import {HALF} from "../../engine/math/units";
import type {ClippedLine} from "../../engine/ui/lines/uiLineClip";
import type {UiLineStyle} from "../../engine/ui/lines/uiLinesPainter";
import type {SnappedUiRect} from "../../engine/ui/node/uiSnapping";
import {lineThicknessPx} from "./uiShapePlacement";

const BRUSH_CENTRE_PX = 1;

export function uiLineBrushPx(style: UiLineStyle): number {
    return style.thickness * lineThicknessPx(style.deviceUnitsPerUiUnitX);
}

export function uiLineBrushBeforePx(brushPx: number): number {
    return Math.floor((brushPx - BRUSH_CENTRE_PX) * HALF);
}

export function uiLineBrushBox(line: ClippedLine, brushPx: number, box: SnappedUiRect): SnappedUiRect {
    const beforePx = uiLineBrushBeforePx(brushPx), afterPx = brushPx - beforePx;
    return box.set(
        Math.floor(Math.min(line.x0, line.x1)) - beforePx, Math.floor(Math.min(line.y0, line.y1)) - beforePx,
        Math.floor(Math.max(line.x0, line.x1)) + afterPx, Math.floor(Math.max(line.y0, line.y1)) + afterPx,
    );
}
