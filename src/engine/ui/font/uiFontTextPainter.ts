import {Resource} from "../../core";
import {HALF} from "../../math/units";
import type {CanvasFontFace} from "../../rendering/text/canvasFontFace";
import {UI_DRAW_FLOATS, UI_DRAW_X, UI_DRAW_Y} from "../node/uiDrawList";
import type {UiDrawList} from "../node/uiDrawList";
import {snappedUiEdge} from "../node/uiSnapping";
import type {SnappedUiRect} from "../node/uiSnapping";
import type {UiTextPainter, UiTextPaintTarget} from "../text/textPainter";
import {blitFontGlyph} from "./fontGlyphBlit";

export function centredBaselinePx(rowHeightPx: number, ascentPx: number, descentPx: number): number {
    return Math.round((rowHeightPx - ascentPx - descentPx) * HALF + ascentPx);
}

export class UiFontTextPainter extends Resource implements UiTextPainter {
    public constructor(public readonly face: CanvasFontFace) {
        super();
    }

    public paint(target: UiTextPaintTarget, list: UiDrawList, command: number, unitWidthPx: number, unitHeightPx: number, clip: Readonly<SnappedUiRect>, rgb: number, depth: number): void {
        const face = this.face, geometry = list.geometry, glyphs = list.glyphs, base = command * UI_DRAW_FLOATS;
        const fontPx = face.fontPxForRow(unitHeightPx);
        const rowTopPx = snappedUiEdge(geometry[base + UI_DRAW_Y], unitHeightPx);
        const baselinePx = rowTopPx + centredBaselinePx(unitHeightPx, face.ascentPerEm * fontPx, face.descentPerEm * fontPx);
        const start = list.glyphStarts[command], end = start + list.glyphCounts[command];
        let penUnits = geometry[base + UI_DRAW_X];
        for (let glyph = start; glyph < end; glyph++) {
            const codePoint = glyphs[glyph];
            blitFontGlyph(target, face.glyph(codePoint, fontPx), snappedUiEdge(penUnits, unitWidthPx), baselinePx, clip, rgb, depth);
            penUnits += face.advanceUnits(codePoint);
        }
    }
}
