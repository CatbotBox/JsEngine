import {describe, expect, test} from "../../engine/testing/harness";
import {BarGlyphCanvas} from "../../engine/testing/barGlyphCanvas";
import {CanvasFontFace} from "../../engine/rendering/text/canvasFontFace";
import {glyphSizeKey} from "../../engine/rendering/text/glyphSource";
import type {GlyphSource} from "../../engine/rendering/text/glyphSource";
import {TextColor} from "../../engine/rendering/textColor";
import {DEFAULT_TEXT_FOREGROUND_RGB, resolveTextColorRgb} from "../../engine/rendering/textColorPalette";
import {UiFontTextMetrics} from "../../engine/ui/font/uiFontTextMetrics";
import {UiFontTextPainter} from "../../engine/ui/font/uiFontTextPainter";
import {UiDrawList} from "../../engine/ui/node/uiDrawList";
import {SnappedUiRect} from "../../engine/ui/node/uiSnapping";
import type {UiGlyphSink} from "../../engine/ui/text/textPainter";
import {placeUiGlyphs} from "./uiGlyphPlacement";

const UNIT_WIDTH_PX = 8, UNIT_HEIGHT_PX = 16;
const FAR_AWAY_UNITS = 1000;
const LOOK_DEFAULT_RGB = 0xd8dee9;
const SIZE_ROWS = 0.75;
const FONT_PX = SIZE_ROWS * UNIT_HEIGHT_PX;
const COVERED = 255;
const TEXT = "abcd";
const SHOWN_TEXT = "ab";
const TEXT_X_UNITS = 1.4, TEXT_Y_UNITS = 2;
const SNAPPED_LEFT_PX = 11;
const CLIP_COLUMNS = 3;
const UNSCALED = 1;
const FIRST_COMMAND = 0;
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
    readonly rgb: number;
}

class RecordingGlyphSink implements UiGlyphSink {
    public readonly runs: Run[] = [];
    public readonly placed: Placed[] = [];

    public beginGlyphRun(glyphSet: object, sizeKey: number, rgb: number): void {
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

function textList(x: number, y: number, color: TextColor, clipRightUnits: number, painterOrNone?: UiFontTextPainter): UiDrawList {
    const list = new UiDrawList();
    if (painterOrNone !== undefined) list.textMetrics = new UiFontTextMetrics(painterOrNone.face, painterOrNone);
    list.clear();
    list.beginRoot(UNSCALED);
    list.clipTo(0, 0, clipRightUnits, FAR_AWAY_UNITS);
    list.beginProseText(x, y, color);
    for (const glyph of TEXT) list.addGlyph(glyph.codePointAt(0)!, list.textMetrics.advanceOf(glyph.codePointAt(0)!));
    list.finish();
    return list;
}

function clipOf(rightPx: number): SnappedUiRect {
    return new SnappedUiRect().set(0, 0, rightPx, FAR_AWAY_UNITS);
}

describe("placeUiGlyphs", () => {
    test("cell text steps one unit per column from its snapped origin and fetches coverage only for glyphs that show in the clip", () => {
        const sink = new RecordingGlyphSink(), source = new CountingGlyphSource();
        placeUiGlyphs(textList(TEXT_X_UNITS, TEXT_Y_UNITS, TextColor.YELLOW, FAR_AWAY_UNITS), FIRST_COMMAND, UNIT_WIDTH_PX, UNIT_HEIGHT_PX, clipOf(CLIP_COLUMNS * UNIT_WIDTH_PX), source, sink);
        expect(sink.runs).toEqual([{glyphSet: source, sizeKey: glyphSizeKey(UNIT_WIDTH_PX, UNIT_HEIGHT_PX), rgb: YELLOW_RGB}]);
        expect(sink.placed).toEqual([...SHOWN_TEXT].map((glyph, column) => ({
            codePoint: glyph.codePointAt(0)!, leftPx: SNAPPED_LEFT_PX + column * UNIT_WIDTH_PX, topPx: TEXT_Y_UNITS * UNIT_HEIGHT_PX, widthPx: UNIT_WIDTH_PX, heightPx: UNIT_HEIGHT_PX,
        })));
        expect(source.requested).toEqual([...SHOWN_TEXT].map(glyph => glyph.codePointAt(0)!));
    });

    test("font text goes through the painter: one run of its face at the row's font size, pens on the face's advances, and the default colour replaced", () => {
        const face = new CanvasFontFace(new BarGlyphCanvas().create, "Fake Sans", SIZE_ROWS);
        const painter = new UiFontTextPainter(face, LOOK_DEFAULT_RGB);
        const sink = new RecordingGlyphSink();
        const list = textList(0, 0, TextColor.DEFAULT, FAR_AWAY_UNITS, painter);
        placeUiGlyphs(list, FIRST_COMMAND, UNIT_WIDTH_PX, UNIT_HEIGHT_PX, clipOf(FAR_AWAY_UNITS), new CountingGlyphSource(), sink);
        expect(sink.runs).toEqual([{glyphSet: face, sizeKey: FONT_PX, rgb: LOOK_DEFAULT_RGB}]);
        let penUnits = 0;
        const expectedLefts = [...TEXT].map(glyph => {
            const left = Math.round(penUnits * UNIT_WIDTH_PX) + face.glyph(glyph.codePointAt(0)!, FONT_PX).leftPx;
            penUnits += face.advanceUnits(glyph.codePointAt(0)!);
            return left;
        });
        expect(sink.placed.map(placed => placed.leftPx)).toEqual(expectedLefts);
        expect(new Set(sink.placed.map(placed => placed.topPx)).size).toBe(1);
    });

    test("font glyphs wholly outside the clip are not placed", () => {
        const face = new CanvasFontFace(new BarGlyphCanvas().create, "Fake Sans", SIZE_ROWS);
        const sink = new RecordingGlyphSink();
        const list = textList(0, 0, TextColor.YELLOW, FAR_AWAY_UNITS, new UiFontTextPainter(face));
        const firstGlyph = face.glyph(TEXT.codePointAt(0)!, FONT_PX);
        placeUiGlyphs(list, FIRST_COMMAND, UNIT_WIDTH_PX, UNIT_HEIGHT_PX, clipOf(firstGlyph.leftPx + firstGlyph.widthPx), new CountingGlyphSource(), sink);
        expect(sink.placed.map(placed => placed.codePoint)).toEqual([TEXT.codePointAt(0)!]);
    });
});

describe("SnappedUiRect.overlaps", () => {
    test("is true only when the rect and the box share at least one pixel", () => {
        const rect = new SnappedUiRect().set(10, 10, 20, 20);
        expect([rect.overlaps(19, 19, 25, 25), rect.overlaps(20, 10, 25, 20), rect.overlaps(0, 0, 10, 30), rect.overlaps(12, 12, 12, 18)]).toEqual([true, false, false, false]);
    });
});
