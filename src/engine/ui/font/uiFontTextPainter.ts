import {Resource} from "../../core";
import {HALF} from "../../math/units";
import type {Color} from "../../rendering/color";
import type {CanvasFontFace} from "../../rendering/text/canvasFontFace";
import {TextColor} from "../../rendering/textColor";
import {DEFAULT_TEXT_FOREGROUND_RGB} from "../../rendering/textColorPalette";
import {UI_DRAW_FLOATS, UI_DRAW_X, UI_DRAW_Y} from "../node/uiDrawList";
import type {UiDrawList} from "../node/uiDrawList";
import {snappedUiEdge} from "../node/uiSnapping";
import type {SnappedUiRect} from "../node/uiSnapping";
import {UI_HEADING_FACE} from "../text/textMetrics";
import type {UiGlyphSink, UiTextPainter} from "../text/textPainter";

export function centredBaselinePx(rowHeightPx: number, ascentPx: number, descentPx: number): number {
    return Math.round((rowHeightPx - ascentPx - descentPx) * HALF + ascentPx);
}

export class UiFontTextPainter extends Resource implements UiTextPainter {
    public constructor(public readonly face: CanvasFontFace, private readonly defaultRgb: Color = DEFAULT_TEXT_FOREGROUND_RGB, private readonly headingFace: CanvasFontFace = face) {
        super();
    }

    public faceOf(face?: number): CanvasFontFace {
        return face === UI_HEADING_FACE ? this.headingFace : this.face;
    }

    public placeGlyphs(list: UiDrawList, command: number, unitWidthPx: number, unitHeightPx: number, clip: Readonly<SnappedUiRect>, rgb: Color, sink: UiGlyphSink): void {
        const face = this.faceOf(list.faces[command]), geometry = list.geometry, glyphs = list.glyphs, base = command * UI_DRAW_FLOATS;
        const fontPx = face.fontPxForRow(unitHeightPx);
        const rowTopPx = snappedUiEdge(geometry[base + UI_DRAW_Y], unitHeightPx);
        const baselinePx = rowTopPx + centredBaselinePx(unitHeightPx, face.ascentPerEm * fontPx, face.descentPerEm * fontPx);
        const start = list.glyphStarts[command], end = start + list.glyphCounts[command];
        sink.beginGlyphRun(face, fontPx, TextColor.isDefault(list.colors[command] as TextColor) ? this.defaultRgb : rgb);
        let penUnits = geometry[base + UI_DRAW_X];
        for (let glyph = start; glyph < end; glyph++) {
            const codePoint = glyphs[glyph], placed = face.glyph(codePoint, fontPx);
            const leftPx = snappedUiEdge(penUnits, unitWidthPx) + placed.leftPx, topPx = baselinePx + placed.topPx;
            if (clip.overlaps(leftPx, topPx, leftPx + placed.widthPx, topPx + placed.heightPx)) {
                sink.placeGlyph(codePoint, placed.mask, placed.widthPx, placed.heightPx, leftPx, topPx);
            }
            penUnits += face.advanceUnits(codePoint);
        }
    }
}
