import {describe, expect, test} from "../../../engine/testing/harness";
import {BarGlyphCanvas} from "../../../engine/testing/barGlyphCanvas";
import {Color} from "../../../engine/rendering/color";
import {CanvasFontFace} from "../../../engine/rendering/text/canvasFontFace";
import {PixelFontGlyphSource} from "../../../engine/rendering/text/pixelFontGlyphSource";
import {TextColor} from "../../../engine/rendering/textColor";
import {resolveTextColorRgb} from "../../../engine/rendering/textColorPalette";
import {UiFontTextPainter} from "../../../engine/ui/font/uiFontTextPainter";
import {UI_HEADING_FACE, UI_PROSE_FACE} from "../../../engine/ui/text/textMetrics";
import {SnappedUiRect} from "../../../engine/ui/node/uiSnapping";
import type {UiGlyphSink} from "../../../engine/ui/text/textPainter";
import {placeUiGlyphs} from "../../pixels/uiGlyphPlacement";
import {UiGpuAtlasMirror} from "../testing/uiGpuAtlasMirror";
import {BUILT_FRAME, builtInstances, drawListOf, drawText, edges, FAR_AWAY_UNITS, WHOLE_BUILT_FRAME} from "../testing/uiGpuBuilding";
import {decodedRgbOf} from "../testing/uiGpuReferenceRaster";
import type {DecodedUiGpuInstance, UiGpuEdges} from "../testing/uiGpuReferenceRaster";
import {UiGpuInstanceBuilder} from "./uiGpuInstanceBuilder";
import {UI_GPU_GLYPH} from "./uiGpuInstances";

const CODE_A = "a".codePointAt(0)!;
const LOOK_DEFAULT_RGB = Color.hex("#d8dee9");
const SIZE_ROWS = 0.75;
const HEADING_SIZE_ROWS = 0.5;
const PIXEL_FONT = new PixelFontGlyphSource();

function texelsUnder(mirror: UiGpuAtlasMirror, {rect, atlasOrigin}: DecodedUiGpuInstance): number[] {
    return Array.from({length: rect.bottom - rect.top}, (_, row) => {
        const start = (atlasOrigin.y + row) * mirror.sidePx + atlasOrigin.x;
        return [...mirror.texels.subarray(start, start + rect.right - rect.left)];
    }).flat();
}

describe("UiGpuInstanceBuilder text", () => {
    test("cell text is one opaque glyph instance per inked glyph in its scale's unit box, over the mask the CPU blends at that size", () => {
        const builder = new UiGpuInstanceBuilder(), instances = builtInstances(drawListOf(list => {
            drawText(list, "a b", 2, 1, TextColor.RED);
            list.useScale(1.5);
            drawText(list, "a", 1, 1, TextColor.RED);
        }), builder), mirror = new UiGpuAtlasMirror().mirror(builder.atlas), red = resolveTextColorRgb(TextColor.RED, Color.BLACK);
        expect(instances.map(({kind, rect, clip, color}) => [kind, rect, clip, decodedRgbOf(color), color.a])).toEqual([
            [UI_GPU_GLYPH, edges(16, 16, 24, 32), WHOLE_BUILT_FRAME, red, 1],
            [UI_GPU_GLYPH, edges(32, 16, 40, 32), WHOLE_BUILT_FRAME, red, 1],
            [UI_GPU_GLYPH, edges(12, 24, 24, 48), WHOLE_BUILT_FRAME, red, 1],
        ]);
        expect([texelsUnder(mirror, instances[0]), texelsUnder(mirror, instances[2])]).toEqual([[...PIXEL_FONT.coverage(CODE_A, 8, 16)], [...PIXEL_FONT.coverage(CODE_A, 12, 24)]]);
    });

    test("glyphs past the clip add nothing, and those it cuts keep their whole rect with the snapped clip", () => {
        const instances = builtInstances(drawListOf(list => {
            list.clipTo(0, 0, 4.5, FAR_AWAY_UNITS);
            drawText(list, "abcdefgh", 0, 0, TextColor.RED);
        }));
        expect([instances.length, instances.at(-1)!.rect.right, instances.at(-1)!.clip.right]).toEqual([5, 40, 36]);
    });

    test("font text lands where the shared placement puts it, in the painter's default colour when the text has none", () => {
        const face = new CanvasFontFace(new BarGlyphCanvas().create, "Fake Sans", SIZE_ROWS);
        const list = drawListOf(drawn => drawText(drawn, "abc", 2, 1, TextColor.DEFAULT), 1, new UiFontTextPainter(face, LOOK_DEFAULT_RGB));
        const placed: UiGpuEdges[] = [], sink: UiGlyphSink = {
            beginGlyphRun: () => undefined,
            placeGlyph: (_codePoint, _mask, widthPx, heightPx, leftPx, topPx) => placed.push(edges(leftPx, topPx, leftPx + widthPx, topPx + heightPx)),
        };
        placeUiGlyphs(list, 0, 8, 16, new SnappedUiRect().set(0, 0, BUILT_FRAME.widthPx, BUILT_FRAME.heightPx), PIXEL_FONT, sink);
        const builder = new UiGpuInstanceBuilder(), instances = builtInstances(list, builder);
        expect(instances.map(({rect, color}) => [rect, decodedRgbOf(color)])).toEqual(placed.map(rect => [rect, LOOK_DEFAULT_RGB]));
        expect(texelsUnder(new UiGpuAtlasMirror().mirror(builder.atlas), instances[0])).toEqual([...face.glyph(CODE_A, SIZE_ROWS * 16).mask]);
    });

    test("the same letter in the normal and the heading face keeps two masks in the atlas, each on its own face's baseline", () => {
        const [face, headingFace] = [SIZE_ROWS, HEADING_SIZE_ROWS].map(sizeRows => new CanvasFontFace(new BarGlyphCanvas().create, "Fake Sans", sizeRows));
        const drawnWith = (painter: UiFontTextPainter) => {
            const builder = new UiGpuInstanceBuilder(), instances = builtInstances(drawListOf(drawn => {
                for (const shownFace of [UI_PROSE_FACE, UI_HEADING_FACE]) {
                    drawn.beginProseText(shownFace, 0, TextColor.RED, TextColor.DEFAULT, shownFace);
                    drawn.addGlyph(CODE_A, 1);
                }
            }, 1, painter), builder);
            return {glyphs: builder.atlas.glyphCount, heights: instances.map(({rect}) => rect.bottom - rect.top)};
        };
        expect(drawnWith(new UiFontTextPainter(face)).glyphs).toBe(1);
        const two = drawnWith(new UiFontTextPainter(face, LOOK_DEFAULT_RGB, headingFace)), sameSize = new CanvasFontFace(new BarGlyphCanvas().create, "Fake Title", SIZE_ROWS);
        expect([two.glyphs, two.heights]).toEqual([2, [SIZE_ROWS, HEADING_SIZE_ROWS].map(sizeRows => face.glyph(CODE_A, sizeRows * 16).heightPx)]);
        expect(drawnWith(new UiFontTextPainter(face, LOOK_DEFAULT_RGB, sameSize)).glyphs).toBe(2);
    });

    test("building the same text again places the same glyphs, adds none and uploads nothing", () => {
        const builder = new UiGpuInstanceBuilder(), list = drawListOf(drawn => drawText(drawn, "hello world", 0, 0, TextColor.YELLOW)), first = builtInstances(list, builder);
        builder.atlas.takeUploads();
        const added = builder.atlas.addedGlyphs;
        expect(builtInstances(list, builder)).toEqual(first);
        expect([builder.atlas.takeUploads(), builder.atlas.addedGlyphs]).toEqual([[], added]);
    });
});
