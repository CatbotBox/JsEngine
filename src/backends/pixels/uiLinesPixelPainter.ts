import {DEFAULT_TEXT_FOREGROUND_RGB, resolveTextColorRgb} from "../../engine/rendering/textColorPalette";
import type {ClippedLine} from "../../engine/ui/lines/uiLineClip";
import type {ReadonlyUiLines} from "../../engine/ui/lines/uiLines";
import {UiLinesPainter} from "../../engine/ui/lines/uiLinesPainter";
import type {UiLineDirection, UiLineStyle} from "../../engine/ui/lines/uiLinesPainter";
import {UiLineWalk} from "../../engine/ui/lines/uiLineWalk";
import {SnappedUiRect} from "../../engine/ui/node/uiSnapping";
import type {PixelFramebuffer} from "./pixelFramebuffer";
import {uiLineBrushBeforePx, uiLineBrushBox, uiLineBrushPx} from "./uiLineBrush";

const UI_DEPTH = -Infinity;

export class UiLinesPixelPainter extends UiLinesPainter<PixelFramebuffer> {
    private readonly _walk = new UiLineWalk();
    private readonly _box = new SnappedUiRect();

    public constructor(lines: ReadonlyUiLines) {
        super(lines);
    }

    public drawLine(framebuffer: PixelFramebuffer, line: ClippedLine, _direction: UiLineDirection, style: UiLineStyle, visible: SnappedUiRect): void {
        const rgb = resolveTextColorRgb(style.color, DEFAULT_TEXT_FOREGROUND_RGB);
        const brushPx = uiLineBrushPx(style), before = uiLineBrushBeforePx(brushPx), after = brushPx - before;
        const box = uiLineBrushBox(line, brushPx, this._box).intersect(visible);
        if (box.isEmpty) return;
        const {left, top, right, bottom} = box;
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
