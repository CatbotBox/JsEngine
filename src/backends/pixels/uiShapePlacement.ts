import {HALF} from "../../engine/math/units";
import type {Color} from "../../engine/rendering/color";
import type {TextColor} from "../../engine/rendering/textColor";
import {DEFAULT_TEXT_BACKGROUND_RGB, DEFAULT_TEXT_FOREGROUND_RGB, resolveTextColorRgb} from "../../engine/rendering/textColorPalette";
import {UI_BORDER_DOUBLE, UI_BORDER_NONE, UI_BORDER_THICK, UI_DRAW_BORDER, UI_DRAW_CARET, UI_DRAW_FILL} from "../../engine/ui/node/uiDrawList";
import type {UiDrawList} from "../../engine/ui/node/uiDrawList";
import type {SnappedUiRect} from "../../engine/ui/node/uiSnapping";

export const CARET_WIDTH_PX = 1;
export const SQUARE_CORNER_RADIUS_PX = 0;

const UNIT_WIDTH_PX_PER_LINE_PX = 8;
const MIN_LINE_PX = 1;
const THICK_LINE_FACTOR = 2;
const DOUBLE_LINE_SPAN_FACTOR = 4;
const DOUBLE_LINE_SECOND_OFFSET_FACTOR = 3;

export interface UiShapeSink {
    fillShape(left: number, top: number, right: number, bottom: number, cornerRadiusPx: number, rgb: Color): void;
    outlineShape(left: number, top: number, right: number, bottom: number, thicknessPx: number, outerRadiusPx: number, innerRadiusPx: number, rgb: Color): void;
}

export function lineThicknessPx(unitWidthPx: number): number {
    return Math.max(MIN_LINE_PX, Math.round(unitWidthPx / UNIT_WIDTH_PX_PER_LINE_PX));
}

export function clampedCornerRadiusPx(radiusPx: number, left: number, top: number, right: number, bottom: number): number {
    return Math.max(SQUARE_CORNER_RADIUS_PX, Math.min(radiusPx, (right - left) * HALF, (bottom - top) * HALF));
}

function centredOffsetPx(unitPx: number, spanPx: number): number {
    return Math.max(0, Math.floor((unitPx - spanPx) * HALF));
}

function hasArea(left: number, top: number, right: number, bottom: number): boolean {
    return left < right && top < bottom;
}

export function placeUiShape(list: UiDrawList, command: number, rect: SnappedUiRect, unitWidthPx: number, unitHeightPx: number, sink: UiShapeSink): void {
    const kind = list.kinds[command], color = list.colors[command] as TextColor;
    if (kind === UI_DRAW_CARET) {
        placeCaret(rect, resolveTextColorRgb(color, DEFAULT_TEXT_FOREGROUND_RGB), sink);
    } else if (kind === UI_DRAW_FILL) {
        placeFill(rect, list.cornerRadii[command] * unitWidthPx, resolveTextColorRgb(color, DEFAULT_TEXT_BACKGROUND_RGB), sink);
    } else if (kind === UI_DRAW_BORDER) {
        placeBorder(rect, list.borders[command], unitWidthPx, unitHeightPx, list.cornerRadii[command] * unitWidthPx, resolveTextColorRgb(color, DEFAULT_TEXT_FOREGROUND_RGB), sink);
    }
}

function placeCaret(rect: SnappedUiRect, rgb: Color, sink: UiShapeSink): void {
    const right = rect.left + CARET_WIDTH_PX;
    if (hasArea(rect.left, rect.top, right, rect.bottom)) sink.fillShape(rect.left, rect.top, right, rect.bottom, SQUARE_CORNER_RADIUS_PX, rgb);
}

function placeFill(rect: SnappedUiRect, cornerRadiusPx: number, rgb: Color, sink: UiShapeSink): void {
    if (!hasArea(rect.left, rect.top, rect.right, rect.bottom)) return;
    sink.fillShape(rect.left, rect.top, rect.right, rect.bottom, clampedCornerRadiusPx(cornerRadiusPx, rect.left, rect.top, rect.right, rect.bottom), rgb);
}

function placeBorder(rect: SnappedUiRect, border: number, unitWidthPx: number, unitHeightPx: number, cornerRadiusPx: number, rgb: Color, sink: UiShapeSink): void {
    if (border === UI_BORDER_NONE || rect.isEmpty) return;
    const line = lineThicknessPx(unitWidthPx);
    if (border === UI_BORDER_DOUBLE) {
        const firstX = centredOffsetPx(unitWidthPx, DOUBLE_LINE_SPAN_FACTOR * line);
        const firstY = centredOffsetPx(unitHeightPx, DOUBLE_LINE_SPAN_FACTOR * line);
        const step = DOUBLE_LINE_SECOND_OFFSET_FACTOR * line;
        placeOutline(rect, firstX, firstY, line, cornerRadiusPx, rgb, sink);
        placeOutline(rect, firstX + step, firstY + step, line, cornerRadiusPx, rgb, sink);
        return;
    }
    const thickness = border === UI_BORDER_THICK ? THICK_LINE_FACTOR * line : line;
    placeOutline(rect, centredOffsetPx(unitWidthPx, thickness), centredOffsetPx(unitHeightPx, thickness), thickness, cornerRadiusPx, rgb, sink);
}

function placeOutline(rect: SnappedUiRect, insetX: number, insetY: number, thickness: number, cornerRadiusPx: number, rgb: Color, sink: UiShapeSink): void {
    const left = rect.left + insetX, right = rect.right - insetX;
    const top = rect.top + insetY, bottom = rect.bottom - insetY;
    if (!hasArea(left, top, right, bottom)) return;
    const outerRadiusPx = clampedCornerRadiusPx(cornerRadiusPx - insetX, left, top, right, bottom);
    const innerRadiusPx = clampedCornerRadiusPx(outerRadiusPx - thickness, left + thickness, top + thickness, right - thickness, bottom - thickness);
    sink.outlineShape(left, top, right, bottom, thickness, outerRadiusPx, innerRadiusPx, rgb);
}
