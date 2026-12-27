import {describe, expect, test} from "../../engine/testing/harness";
import type {Color} from "../../engine/rendering/color";
import {glyphSizeKey} from "../../engine/rendering/text/glyphSource";
import type {GlyphSource} from "../../engine/rendering/text/glyphSource";
import {TextColor} from "../../engine/rendering/textColor";
import {DEFAULT_TEXT_FOREGROUND_RGB, resolveTextColorRgb} from "../../engine/rendering/textColorPalette";
import {UiDrawList} from "../../engine/ui/node/uiDrawList";
import {SnappedUiRect} from "../../engine/ui/node/uiSnapping";
import type {UiGlyphSink} from "../../engine/ui/text/textPainter";
import {placeUiGlyphs} from "./uiGlyphPlacement";

const UNIT_WIDTH_PX = 8, UNIT_HEIGHT_PX = 16;
const COVERED = 255;
const TEXT = "abcd";
const SHOWN_TEXT = "ab";
const TEXT_X_UNITS = 1.4, TEXT_Y_UNITS = 2;
const SNAPPED_LEFT_PX = 11;
const CLIP_COLUMNS = 3;
const YELLOW_RGB = resolveTextColorRgb(TextColor.YELLOW, DEFAULT_TEXT_FOREGROUND_RGB);

interface Placed {
    readonly codePoint: number;
    readonly leftPx: number;
    readonly topPx: number;
    readonly widthPx: number;
    readonly heightPx: number;
}

interface Run {
    readonly glyphSet: object;
    readonly sizeKey: number;
    readonly rgb: Color;
}

class RecordingGlyphSink implements UiGlyphSink {
    public readonly runs: Run[] = [];
    public readonly placed: Placed[] = [];

    public beginGlyphRun(glyphSet: object, sizeKey: number, rgb: Color): void {
        this.runs.push({glyphSet, sizeKey, rgb});
    }

    public placeGlyph(codePoint: number, _mask: Uint8Array, maskWidthPx: number, maskHeightPx: number, leftPx: number, topPx: number): void {
        this.placed.push({codePoint, leftPx, topPx, widthPx: maskWidthPx, heightPx: maskHeightPx});
    }
}

class CountingGlyphSource implements GlyphSource {
    public readonly requested: number[] = [];

    public coverage(codePoint: number, widthPx: number, heightPx: number): Uint8Array {
        this.requested.push(codePoint);
        return new Uint8Array(widthPx * heightPx).fill(COVERED);
    }
}

describe("placeUiGlyphs", () => {
    test("cell text steps one unit per column from its snapped origin and fetches coverage only for glyphs that show in the clip", () => {
        const sink = new RecordingGlyphSink(), source = new CountingGlyphSource();
        const list = new UiDrawList();
        list.clear();
        list.beginRoot(1);
        list.beginProseText(TEXT_X_UNITS, TEXT_Y_UNITS, TextColor.YELLOW);
        for (const glyph of TEXT) list.addGlyph(glyph.codePointAt(0)!, 1);
        list.finish();
        placeUiGlyphs(list, 0, UNIT_WIDTH_PX, UNIT_HEIGHT_PX, new SnappedUiRect().set(0, 0, CLIP_COLUMNS * UNIT_WIDTH_PX, 100), source, sink);
        expect(sink.runs).toEqual([{glyphSet: source, sizeKey: glyphSizeKey(UNIT_WIDTH_PX, UNIT_HEIGHT_PX), rgb: YELLOW_RGB}]);
        expect(sink.placed).toEqual([...SHOWN_TEXT].map((glyph, column) => ({
            codePoint: glyph.codePointAt(0)!, leftPx: SNAPPED_LEFT_PX + column * UNIT_WIDTH_PX, topPx: TEXT_Y_UNITS * UNIT_HEIGHT_PX, widthPx: UNIT_WIDTH_PX, heightPx: UNIT_HEIGHT_PX,
        })));
        expect(source.requested).toEqual([...SHOWN_TEXT].map(glyph => glyph.codePointAt(0)!));
    });
});

describe("SnappedUiRect.overlaps", () => {
    test("is true only when the rect and the box share at least one pixel", () => {
        const rect = new SnappedUiRect().set(10, 10, 20, 20);
        expect([rect.overlaps(19, 19, 25, 25), rect.overlaps(20, 10, 25, 20), rect.overlaps(0, 0, 10, 30), rect.overlaps(12, 12, 12, 18)]).toEqual([true, false, false, false]);
    });
});
