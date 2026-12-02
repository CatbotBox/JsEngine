import {DEFAULT_TEXT_FOREGROUND_RGB, resolveTextColorRgb} from "../../engine/rendering/textColorPalette";
import type {ClippedLine} from "../../engine/ui/lines/uiLineClip";
import type {ReadonlyUiLines} from "../../engine/ui/lines/uiLines";
import {UiLinesPainter} from "../../engine/ui/lines/uiLinesPainter";
import type {UiLineDirection, UiLineStyle} from "../../engine/ui/lines/uiLinesPainter";
import {UiLineWalk} from "../../engine/ui/lines/uiLineWalk";
import type {SnappedUiRect} from "../../engine/ui/node/uiSnapping";
import {HALF} from "../../engine/math/units";
import type {PixelFramebuffer} from "./pixelFramebuffer";
import {lineThicknessPx} from "./uiPixelPassSystem";

const UI_DEPTH = -Infinity;
const BRUSH_CENTRE_PX = 1;

export class UiLinesPixelPainter extends UiLinesPainter<PixelFramebuffer> {
    private readonly _walk = new UiLineWalk();

    public constructor(lines: ReadonlyUiLines) {
        super(lines);
    }

    protected drawLine(framebuffer: PixelFramebuffer, line: ClippedLine, _direction: UiLineDirection, style: UiLineStyle, visible: SnappedUiRect): void {
        const rgb = resolveTextColorRgb(style.color, DEFAULT_TEXT_FOREGROUND_RGB);
        const brushPx = style.thickness * lineThicknessPx(style.deviceUnitsPerUiUnitX);
        const before = Math.floor((brushPx - BRUSH_CENTRE_PX) * HALF), after = brushPx - before;
        const left = Math.max(visible.left, Math.floor(Math.min(line.x0, line.x1)) - before), right = Math.min(visible.right, Math.floor(Math.max(line.x0, line.x1)) + after);
        const top = Math.max(visible.top, Math.floor(Math.min(line.y0, line.y1)) - before), bottom = Math.min(visible.bottom, Math.floor(Math.max(line.y0, line.y1)) + after);
        if (left >= right || top >= bottom) return;
        framebuffer.markDrawn(left, top, right, bottom);
        const widthPx = framebuffer.widthPx, walk = this._walk.begin(line.x0, line.y0, line.x1, line.y1);
        while (walk.next()) {
            const brushLeft = Math.max(left, walk.x - before), brushRight = Math.min(right, walk.x + after);
            const brushTop = Math.max(top, walk.y - before), brushBottom = Math.min(bottom, walk.y + after);
            for (let y = brushTop; y < brushBottom; y++) {
                const row = y * widthPx;
                for (let x = brushLeft; x < brushRight; x++) framebuffer.writeRgb(row + x, UI_DEPTH, rgb);
            }
        }
    }
}
