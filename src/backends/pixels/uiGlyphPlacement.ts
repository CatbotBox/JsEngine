import type {World} from "../../engine/core";
import type {Color} from "../../engine/rendering/color";
import {glyphSizeKey} from "../../engine/rendering/text/glyphSource";
import type {GlyphSource} from "../../engine/rendering/text/glyphSource";
import {HostGlyphSource} from "../../engine/rendering/text/hostGlyphSource";
import type {TextColor} from "../../engine/rendering/textColor";
import {DEFAULT_TEXT_FOREGROUND_RGB, resolveTextColorRgb} from "../../engine/rendering/textColorPalette";
import {UI_GLYPH_SOURCES, UiDisplaySettings} from "../../engine/ui/node/uiDisplaySettings";
import {UI_DRAW_FLOATS, UI_DRAW_FONT_TEXT, UI_DRAW_X, UI_DRAW_Y} from "../../engine/ui/node/uiDrawList";
import type {UiDrawList} from "../../engine/ui/node/uiDrawList";
import {snappedUiEdge} from "../../engine/ui/node/uiSnapping";
import type {SnappedUiRect} from "../../engine/ui/node/uiSnapping";
import {glyphColumnsOf} from "../../engine/ui/text/textColumns";
import type {UiGlyphSink} from "../../engine/ui/text/textPainter";

export function selectedUiGlyphSource(world: World, pixelFontGlyphs: GlyphSource): GlyphSource {
    const settings = world.resources.tryGet(UiDisplaySettings);
    if (settings?.glyphSource !== UI_GLYPH_SOURCES.host) return pixelFontGlyphs;
    const host = world.resources.tryGet(HostGlyphSource);
    return host?.familySource ?? host?.source ?? pixelFontGlyphs;
}

export function placeUiGlyphs(list: UiDrawList, command: number, unitWidthPx: number, unitHeightPx: number, clip: Readonly<SnappedUiRect>, cellGlyphs: GlyphSource, sink: UiGlyphSink): void {
    const rgb = resolveTextColorRgb(list.colors[command] as TextColor, DEFAULT_TEXT_FOREGROUND_RGB);
    const fontPainter = list.kinds[command] === UI_DRAW_FONT_TEXT ? list.textMetrics.painter : undefined;
    if (fontPainter === undefined) placeCellGlyphs(list, command, unitWidthPx, unitHeightPx, clip, cellGlyphs, rgb, sink);
    else fontPainter.placeGlyphs(list, command, unitWidthPx, unitHeightPx, clip, rgb, sink);
}

function placeCellGlyphs(list: UiDrawList, command: number, unitWidthPx: number, unitHeightPx: number, clip: Readonly<SnappedUiRect>, cellGlyphs: GlyphSource, rgb: Color, sink: UiGlyphSink): void {
    const base = command * UI_DRAW_FLOATS, geometry = list.geometry, glyphs = list.glyphs;
    const leftPx = snappedUiEdge(geometry[base + UI_DRAW_X], unitWidthPx);
    const topPx = snappedUiEdge(geometry[base + UI_DRAW_Y], unitHeightPx), bottomPx = topPx + unitHeightPx;
    const start = list.glyphStarts[command], end = start + list.glyphCounts[command];
    sink.beginGlyphRun(cellGlyphs, glyphSizeKey(unitWidthPx, unitHeightPx), rgb);
    let column = 0;
    for (let glyph = start; glyph < end; glyph++) {
        const codePoint = glyphs[glyph], boxLeftPx = leftPx + column * unitWidthPx;
        if (clip.overlaps(boxLeftPx, topPx, boxLeftPx + unitWidthPx, bottomPx)) {
            sink.placeGlyph(codePoint, cellGlyphs.coverage(codePoint, unitWidthPx, unitHeightPx), unitWidthPx, unitHeightPx, boxLeftPx, topPx);
        }
        column += glyphColumnsOf(codePoint);
    }
}
