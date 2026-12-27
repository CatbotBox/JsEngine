import type {Color} from "../../rendering/color";
import type {SnappedUiRect} from "../node/uiSnapping";
import {clampedCornerPx, unitWidthPxOf} from "./roundedRows";
import type {UiBoxPaintPainter} from "./uiBoxPaintPainter";

export const UI_BOX_PAINT_NO_EDGES = 0;
export const UI_BOX_PAINT_TOP_EDGE = 1;
export const UI_BOX_PAINT_BOTTOM_EDGE = 2;
export const UI_BOX_PAINT_LEFT_EDGE = 4;
export const UI_BOX_PAINT_RIGHT_EDGE = 8;
export const UI_BOX_PAINT_ALL_EDGES = UI_BOX_PAINT_TOP_EDGE | UI_BOX_PAINT_BOTTOM_EDGE | UI_BOX_PAINT_LEFT_EDGE | UI_BOX_PAINT_RIGHT_EDGE;
export const UI_BOX_PAINT_NO_FILL = 0;

export interface UiBoxPaintSink {
    fillBox(area: SnappedUiRect, radiusPx: number, rgb: Color, opacity: number): void;
    outlineBox(area: SnappedUiRect, linePx: number, outerRadiusPx: number, innerRadiusPx: number, rgb: Color): void;
    edgeLines(area: SnappedUiRect, edges: number, linePx: number, rgb: Color): void;
}

function innerRadiusPxOf(area: SnappedUiRect, radiusPx: number, linePx: number): number {
    return clampedCornerPx(radiusPx - linePx, area.left + linePx, area.top + linePx, area.right - linePx, area.bottom - linePx);
}

export function placeUiBoxPaint(painter: UiBoxPaintPainter, area: SnappedUiRect, sink: UiBoxPaintSink): void {
    if (!painter.drawsAnything) return;
    const radiusPx = clampedCornerPx(painter.radiusUnits * unitWidthPxOf(area, painter.widthUnits, painter.heightUnits), area.left, area.top, area.right, area.bottom);
    if (painter.fillOpacity > UI_BOX_PAINT_NO_FILL) sink.fillBox(area, radiusPx, painter.fillRgb, painter.fillOpacity);
    const edges = painter.edges, linePx = painter.linePx;
    if (edges === UI_BOX_PAINT_ALL_EDGES) sink.outlineBox(area, linePx, radiusPx, innerRadiusPxOf(area, radiusPx, linePx), painter.lineRgb);
    else if (edges !== UI_BOX_PAINT_NO_EDGES) sink.edgeLines(area, edges, linePx, painter.lineRgb);
}
