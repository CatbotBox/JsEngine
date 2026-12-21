import {HALF} from "../../../engine/math/units";
import {CHANNEL_MAX} from "../../../engine/rendering/packedRgb";
import {DEFAULT_TEXT_FOREGROUND_RGB, resolveTextColorRgb} from "../../../engine/rendering/textColorPalette";
import type {ClippedLine} from "../../../engine/ui/lines/uiLineClip";
import type {UiLineDirection, UiLineSink, UiLineStyle} from "../../../engine/ui/lines/uiLinesPainter";
import type {SnappedUiRect} from "../../../engine/ui/node/uiSnapping";
import {uiLineBrushBeforePx, uiLineBrushPx} from "../../pixels/uiLineBrush";
import {UI_GPU_HALF_PIXEL} from "./shaders/uiGpuDrawShader";
import {uiGpuColorOf} from "./uiGpuInstances";
import type {UiGpuInstances} from "./uiGpuInstances";

const NO_LENGTH = 0;
const WALKED_PX = 1;

export function uiLineBrushCentrePx(brushPx: number): number {
    return brushPx * HALF - uiLineBrushBeforePx(brushPx);
}

export function uiLineCapsuleWidthPx(brushPx: number, spanXPx: number, spanYPx: number): number {
    const lengthPx = Math.sqrt(spanXPx * spanXPx + spanYPx * spanYPx);
    if (lengthPx === NO_LENGTH) return brushPx;
    const acrossPx = Math.abs(spanXPx), downPx = Math.abs(spanYPx);
    return (brushPx * Math.max(acrossPx, downPx) + (brushPx - WALKED_PX) * Math.min(acrossPx, downPx)) / lengthPx;
}

export class UiLinesGpuEncoder implements UiLineSink<UiGpuInstances> {
    public drawLine(instances: UiGpuInstances, line: ClippedLine, _direction: UiLineDirection, style: UiLineStyle, visible: SnappedUiRect): void {
        const brushPx = uiLineBrushPx(style), centrePx = uiLineBrushCentrePx(brushPx), halfBrushPx = brushPx * HALF;
        const startX = Math.floor(line.x0) + centrePx, startY = Math.floor(line.y0) + centrePx, endX = Math.floor(line.x1) + centrePx, endY = Math.floor(line.y1) + centrePx;
        const leftX = Math.min(startX, endX), topY = Math.min(startY, endY), rightX = Math.max(startX, endX), bottomY = Math.max(startY, endY);
        if (!visible.overlaps(leftX - halfBrushPx, topY - halfBrushPx, rightX + halfBrushPx, bottomY + halfBrushPx)) return;
        const widthPx = uiLineCapsuleWidthPx(brushPx, endX - startX, endY - startY), reachPx = widthPx * HALF + UI_GPU_HALF_PIXEL;
        instances.pushLine(
            Math.floor(leftX - reachPx), Math.floor(topY - reachPx), Math.ceil(rightX + reachPx), Math.ceil(bottomY + reachPx),
            visible, uiGpuColorOf(resolveTextColorRgb(style.color, DEFAULT_TEXT_FOREGROUND_RGB), CHANNEL_MAX), brushPx, widthPx, startX, startY, endX, endY,
        );
    }
}
