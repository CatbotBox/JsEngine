import {describe, expect, test} from "../../testing/harness";
import {BAR_ASCENT_PER_EM, BAR_DESCENT_PER_EM, BAR_INK_WIDTH_PX, BarGlyphCanvas, BarGlyphContext} from "../../testing/barGlyphCanvas";
import {SCREEN_UNIT_HEIGHT_PER_WIDTH} from "../screenUnits";
import {ADVANCE_STEPS_PER_UNIT, CanvasFontFace, FALLBACK_ADVANCE_PER_EM, FONT_FACE_REFERENCE_SIZE_PX, quantisedAdvanceUnits} from "./canvasFontFace";
import {EMPTY_FONT_FACE_GLYPH, FALLBACK_ASCENT_PER_EM, FALLBACK_DESCENT_PER_EM, MASK_PADDING_PX} from "./fontFaceGlyphs";
import type {GlyphCanvasMetrics} from "./glyphCanvas";

const FAMILY = "Fake Sans";
const SIZE_ROWS = 0.75;
const UNITS_PER_ROW_EM = SIZE_ROWS * SCREEN_UNIT_HEIGHT_PER_WIDTH;
const UNQUANTISED_UNITS = 0.45;
const NEAREST_STEPS = 29;
const PADDED_SIDES = 2;
const LETTER_A = "a".codePointAt(0)!;
const LETTER_W = "W".codePointAt(0)!;
const SPACE = " ".codePointAt(0)!;
const A_ADVANCE_PER_EM = 0.3;
const W_ADVANCE_PER_EM = 1;
const FONT_PX = 12;
const OTHER_FONT_PX = 24;
const OPAQUE_ALPHA = 255;

class MetricFreeContext extends BarGlyphContext {
    public override measureText(text: string): GlyphCanvasMetrics {
        return {width: text === " " ? Number.NaN : super.measureText(text).width};
    }
}

class InkFreeContext extends BarGlyphContext {
    public override measureText(text: string): GlyphCanvasMetrics {
        const {width, fontBoundingBoxAscent, fontBoundingBoxDescent} = super.measureText(text);
        return {width, fontBoundingBoxAscent, fontBoundingBoxDescent};
    }
}

function barFace(): {readonly face: CanvasFontFace, readonly canvas: BarGlyphCanvas} {
    const canvas = new BarGlyphCanvas(new Map([["a", A_ADVANCE_PER_EM], ["W", W_ADVANCE_PER_EM], [" ", 0]]));
    return {face: new CanvasFontFace(canvas.create, FAMILY, SIZE_ROWS), canvas};
}

describe("CanvasFontFace", () => {
    test("advances are UI units at any scale, the em advance times the font's rows times two units per row, quantised to 1/64 unit", () => {
        const {face} = barFace();
        expect(quantisedAdvanceUnits(UNQUANTISED_UNITS)).toBe(NEAREST_STEPS / ADVANCE_STEPS_PER_UNIT);
        expect([face.advanceUnits(LETTER_A), face.advanceUnits(LETTER_W), face.advanceUnits(SPACE)])
            .toEqual([quantisedAdvanceUnits(A_ADVANCE_PER_EM * UNITS_PER_ROW_EM), W_ADVANCE_PER_EM * UNITS_PER_ROW_EM, 0]);
        expect(face.advanceUnits(LETTER_A) * ADVANCE_STEPS_PER_UNIT % 1).toBe(0);
    });

    test("measures each code point once at the reference size on one measuring canvas", () => {
        const {face, canvas} = barFace();
        face.advanceUnits(LETTER_A);
        face.advanceUnits(LETTER_A);
        face.advanceUnits(LETTER_W);
        const measuring = canvas.contexts[0];
        expect([canvas.contexts.length, measuring.font, measuring.measured]).toEqual([1, `${FONT_FACE_REFERENCE_SIZE_PX}px ${FAMILY}`, ["a", "W"]]);
    });

    test("ascent and descent come from the font box, with fallbacks when the canvas reports none, and a missing width falls back too", () => {
        const {face} = barFace();
        expect([face.ascentPerEm, face.descentPerEm]).toEqual([BAR_ASCENT_PER_EM, BAR_DESCENT_PER_EM]);
        const bare = new CanvasFontFace((widthPx, heightPx) => new MetricFreeContext(widthPx, heightPx, new Map()), FAMILY, SIZE_ROWS);
        expect([bare.ascentPerEm, bare.descentPerEm, bare.advanceUnits(SPACE)])
            .toEqual([FALLBACK_ASCENT_PER_EM, FALLBACK_DESCENT_PER_EM, quantisedAdvanceUnits(FALLBACK_ADVANCE_PER_EM * UNITS_PER_ROW_EM)]);
    });

    test("a glyph mask is the alpha of its ink plus a pixel of padding, placed by its bearing from the pen and the baseline", () => {
        const {face} = barFace();
        const glyph = face.glyph(LETTER_A, FONT_PX);
        const inkHeightPx = BAR_ASCENT_PER_EM * FONT_PX;
        expect([glyph.leftPx, glyph.topPx, glyph.widthPx, glyph.heightPx])
            .toEqual([-MASK_PADDING_PX, -inkHeightPx - MASK_PADDING_PX, BAR_INK_WIDTH_PX + PADDED_SIDES * MASK_PADDING_PX, inkHeightPx + PADDED_SIDES * MASK_PADDING_PX]);
        const litRow = Array.from(glyph.mask.subarray(MASK_PADDING_PX * glyph.widthPx, (MASK_PADDING_PX + 1) * glyph.widthPx));
        expect(litRow).toEqual([0, OPAQUE_ALPHA, OPAQUE_ALPHA, 0]);
        expect(Array.from(glyph.mask.subarray(0, glyph.widthPx))).toEqual([0, 0, 0, 0]);
    });

    test("caches one glyph per code point and font size and one scratch canvas per size; ink-free glyphs are empty", () => {
        const {face, canvas} = barFace();
        const first = face.glyph(LETTER_A, FONT_PX);
        expect(face.glyph(LETTER_A, FONT_PX)).toBe(first);
        expect(face.glyph(LETTER_A, OTHER_FONT_PX)).not.toBe(first);
        face.glyph(LETTER_W, FONT_PX);
        expect(canvas.contexts.map(context => [context.font, context.fills.length])).toEqual([[`${FONT_PX}px ${FAMILY}`, 2], [`${OTHER_FONT_PX}px ${FAMILY}`, 1]]);
        const inkFree = new CanvasFontFace((widthPx, heightPx) => new MetricFreeContext(widthPx, heightPx, new Map()), FAMILY, SIZE_ROWS);
        expect(inkFree.glyph(SPACE, FONT_PX)).toBe(EMPTY_FONT_FACE_GLYPH);
    });

    test("without ink bounds a glyph spans its advance and the font box", () => {
        const face = new CanvasFontFace((widthPx, heightPx) => new InkFreeContext(widthPx, heightPx, new Map([["W", W_ADVANCE_PER_EM]])), FAMILY, SIZE_ROWS);
        const glyph = face.glyph(LETTER_W, FONT_PX);
        const ascentPx = BAR_ASCENT_PER_EM * FONT_PX, descentPx = BAR_DESCENT_PER_EM * FONT_PX;
        expect([glyph.leftPx, glyph.topPx, glyph.widthPx, glyph.heightPx])
            .toEqual([-MASK_PADDING_PX, -ascentPx - MASK_PADDING_PX, W_ADVANCE_PER_EM * FONT_PX + PADDED_SIDES * MASK_PADDING_PX, ascentPx + descentPx + PADDED_SIDES * MASK_PADDING_PX]);
    });
});
