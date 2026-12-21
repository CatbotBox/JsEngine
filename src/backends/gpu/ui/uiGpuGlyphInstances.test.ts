import {describe, expect, test} from "../../../engine/testing/harness";
import {BarGlyphCanvas} from "../../../engine/testing/barGlyphCanvas";
import {CanvasFontFace} from "../../../engine/rendering/text/canvasFontFace";
import {PixelFontGlyphSource} from "../../../engine/rendering/text/pixelFontGlyphSource";
import {TextColor} from "../../../engine/rendering/textColor";
import {DEFAULT_TEXT_FOREGROUND_RGB, resolveTextColorRgb} from "../../../engine/rendering/textColorPalette";
import {UiFontTextMetrics} from "../../../engine/ui/font/uiFontTextMetrics";
import {UiFontTextPainter} from "../../../engine/ui/font/uiFontTextPainter";
import {UiDrawList} from "../../../engine/ui/node/uiDrawList";
import {SnappedUiRect} from "../../../engine/ui/node/uiSnapping";
import type {UiGlyphSink} from "../../../engine/ui/text/textPainter";
import {placeUiGlyphs} from "../../pixels/uiGlyphPlacement";
import {UiGpuAtlasMirror} from "../testing/uiGpuAtlasMirror";
import {decodedRgbOf, decodeUiGpuInstance} from "../testing/uiGpuReferenceRaster";
import type {DecodedUiGpuInstance, UiGpuEdges} from "../testing/uiGpuReferenceRaster";
import {UiGlyphAtlas} from "./uiGlyphAtlas";
import {UiGpuInstanceBuilder} from "./uiGpuInstanceBuilder";
import {UI_GPU_GLYPH} from "./uiGpuInstances";

const WIDTH_PX = 320, HEIGHT_PX = 160;
const PIXELS_PER_SCREEN_UNIT_X = 8;
const UNIT_WIDTH_PX = 8, UNIT_HEIGHT_PX = 16;
const UNSCALED = 1;
const ZOOMED = 1.5, ZOOMED_UNIT_WIDTH_PX = 12, ZOOMED_UNIT_HEIGHT_PX = 24;
const FAR_AWAY_UNITS = 10000;
const WHOLE_SCREEN: UiGpuEdges = {left: 0, top: 0, right: WIDTH_PX, bottom: HEIGHT_PX};
const OPAQUE = 1;
const SIZE_ROWS = 0.75;
const LOOK_DEFAULT_RGB = 0xd8dee9;
const TEXT_X_UNITS = 2, TEXT_Y_UNITS = 1;
const CLIP_RIGHT_UNITS = 4;
const SMALL_ATLAS_SIDE_PX = 64;
const GLYPHS_PER_FRAME = 15;
const FIRST_COMMAND = 0;
const CODE_A = "a".codePointAt(0)!;
const CODE_A_UPPER = "A".codePointAt(0)!;
const NO_EVICTIONS = 0, ONE_EVICTION = 1;
const RED_RGB = resolveTextColorRgb(TextColor.RED, DEFAULT_TEXT_FOREGROUND_RGB);
const YELLOW_RGB = resolveTextColorRgb(TextColor.YELLOW, DEFAULT_TEXT_FOREGROUND_RGB);

interface Built {
    readonly instances: DecodedUiGpuInstance[];
    readonly builder: UiGpuInstanceBuilder;
    readonly mirror: UiGpuAtlasMirror;
}

function listOf(draw: (list: UiDrawList) => void, scale: number = UNSCALED, painterOrNone?: UiFontTextPainter): UiDrawList {
    const list = new UiDrawList();
    if (painterOrNone !== undefined) list.textMetrics = new UiFontTextMetrics(painterOrNone.face, painterOrNone);
    list.clear();
    list.beginRoot(scale);
    list.clipTo(0, 0, FAR_AWAY_UNITS, FAR_AWAY_UNITS);
    draw(list);
    list.finish();
    return list;
}

function text(list: UiDrawList, value: string, x: number, y: number, color: TextColor): void {
    list.beginProseText(x, y, color);
    for (const glyph of value) list.addGlyph(glyph.codePointAt(0)!, list.textMetrics.advanceOf(glyph.codePointAt(0)!));
}

function built(list: UiDrawList, builder: UiGpuInstanceBuilder = new UiGpuInstanceBuilder(), glyphs: PixelFontGlyphSource = new PixelFontGlyphSource()): Built {
    const instances = builder.build(list, WIDTH_PX, HEIGHT_PX, PIXELS_PER_SCREEN_UNIT_X, glyphs);
    return {
        instances: Array.from({length: instances.count}, (_, index) => decodeUiGpuInstance(instances.words, index)),
        builder,
        mirror: new UiGpuAtlasMirror().mirror(builder.atlas),
    };
}

function texelsUnder(mirror: UiGpuAtlasMirror, instance: DecodedUiGpuInstance): number[] {
    const widthPx = instance.rect.right - instance.rect.left, texels: number[] = [];
    for (let row = 0; row < instance.rect.bottom - instance.rect.top; row++) {
        const start = (instance.atlasOrigin.y + row) * mirror.sidePx + instance.atlasOrigin.x;
        texels.push(...mirror.texels.subarray(start, start + widthPx));
    }
    return texels;
}

function letters(count: number, first: number): string {
    return String.fromCodePoint(...Array.from({length: count}, (_, index) => first + index));
}

class RecordingGlyphSink implements UiGlyphSink {
    public readonly rects: UiGpuEdges[] = [];

    public beginGlyphRun(): void {
    }

    public placeGlyph(_codePoint: number, _mask: Uint8Array, maskWidthPx: number, maskHeightPx: number, leftPx: number, topPx: number): void {
        this.rects.push({left: leftPx, top: topPx, right: leftPx + maskWidthPx, bottom: topPx + maskHeightPx});
    }
}

describe("UiGpuInstanceBuilder text", () => {
    test("cell text is one opaque glyph instance per inked glyph in its unit box, clipped to its command's clip, over the mask the CPU blends", () => {
        const glyphs = new PixelFontGlyphSource();
        const {instances, mirror} = built(listOf(list => text(list, "a b", TEXT_X_UNITS, TEXT_Y_UNITS, TextColor.RED)), new UiGpuInstanceBuilder(), glyphs);
        const left = TEXT_X_UNITS * UNIT_WIDTH_PX, top = TEXT_Y_UNITS * UNIT_HEIGHT_PX;
        expect(instances.map(instance => [instance.kind, instance.rect])).toEqual([
            [UI_GPU_GLYPH, {left, top, right: left + UNIT_WIDTH_PX, bottom: top + UNIT_HEIGHT_PX}],
            [UI_GPU_GLYPH, {left: left + 2 * UNIT_WIDTH_PX, top, right: left + 3 * UNIT_WIDTH_PX, bottom: top + UNIT_HEIGHT_PX}],
        ]);
        expect(instances.map(instance => [instance.clip, decodedRgbOf(instance.color), instance.color.a])).toEqual([[WHOLE_SCREEN, RED_RGB, OPAQUE], [WHOLE_SCREEN, RED_RGB, OPAQUE]]);
        expect(texelsUnder(mirror, instances[0])).toEqual([...glyphs.coverage(CODE_A, UNIT_WIDTH_PX, UNIT_HEIGHT_PX)]);
    });

    test("glyphs past the clip add nothing, and those it cuts keep their whole rect with the snapped clip", () => {
        const {instances} = built(listOf(list => {
            list.clipTo(0, 0, CLIP_RIGHT_UNITS + 0.5, FAR_AWAY_UNITS);
            text(list, "abcdefgh", 0, 0, TextColor.RED);
        }));
        expect(instances.length).toBe(CLIP_RIGHT_UNITS + 1);
        const last = instances.at(-1)!;
        expect([last.rect.right, last.clip.right]).toEqual([(CLIP_RIGHT_UNITS + 1) * UNIT_WIDTH_PX, (CLIP_RIGHT_UNITS + 0.5) * UNIT_WIDTH_PX]);
    });

    test("text in a zoomed subtree uses the zoomed unit box and its own masks, the same code points keeping their unzoomed ones", () => {
        const glyphs = new PixelFontGlyphSource();
        const {instances, mirror, builder} = built(listOf(list => {
            text(list, "a", 0, 0, TextColor.RED);
            list.useScale(ZOOMED);
            text(list, "a", 1, 1, TextColor.RED);
        }), new UiGpuInstanceBuilder(), glyphs);
        expect(instances.map(instance => instance.rect)).toEqual([
            {left: 0, top: 0, right: UNIT_WIDTH_PX, bottom: UNIT_HEIGHT_PX},
            {left: ZOOMED_UNIT_WIDTH_PX, top: ZOOMED_UNIT_HEIGHT_PX, right: 2 * ZOOMED_UNIT_WIDTH_PX, bottom: 2 * ZOOMED_UNIT_HEIGHT_PX},
        ]);
        expect(builder.atlas.glyphCount).toBe(2);
        expect(texelsUnder(mirror, instances[1])).toEqual([...glyphs.coverage(CODE_A, ZOOMED_UNIT_WIDTH_PX, ZOOMED_UNIT_HEIGHT_PX)]);
    });

    test("font text lands where the shared placement puts it, in the painter's default colour when the text has none", () => {
        const face = new CanvasFontFace(new BarGlyphCanvas().create, "Fake Sans", SIZE_ROWS);
        const painter = new UiFontTextPainter(face, LOOK_DEFAULT_RGB);
        const list = listOf(list => text(list, "abc", TEXT_X_UNITS, TEXT_Y_UNITS, TextColor.DEFAULT), UNSCALED, painter);
        const placed = new RecordingGlyphSink();
        placeUiGlyphs(list, FIRST_COMMAND, UNIT_WIDTH_PX, UNIT_HEIGHT_PX, new SnappedUiRect().set(WHOLE_SCREEN.left, WHOLE_SCREEN.top, WHOLE_SCREEN.right, WHOLE_SCREEN.bottom), new PixelFontGlyphSource(), placed);
        const {instances, mirror} = built(list);
        expect(instances.map(instance => instance.rect)).toEqual(placed.rects);
        expect(instances.every(instance => decodedRgbOf(instance.color) === LOOK_DEFAULT_RGB)).toBe(true);
        expect(texelsUnder(mirror, instances[0])).toEqual([...face.glyph(CODE_A, SIZE_ROWS * UNIT_HEIGHT_PX).mask]);
    });

    test("building the same text again adds no glyphs and uploads nothing", () => {
        const list = listOf(list => text(list, "hello world", 0, 0, TextColor.YELLOW));
        const builder = new UiGpuInstanceBuilder(), glyphs = new PixelFontGlyphSource();
        const first = built(list, builder, glyphs);
        const added = builder.atlas.addedGlyphs, uploaded = builder.atlas.uploadedBytes;
        const again = builder.build(list, WIDTH_PX, HEIGHT_PX, PIXELS_PER_SCREEN_UNIT_X, glyphs);
        expect(Array.from({length: again.count}, (_, index) => decodeUiGpuInstance(again.words, index))).toEqual(first.instances);
        expect(builder.atlas.takeUploads()).toEqual([]);
        expect([builder.atlas.addedGlyphs, builder.atlas.uploadedBytes]).toEqual([added, uploaded]);
        expect(first.instances.map(instance => [decodedRgbOf(instance.color), instance.color.a])).toEqual(first.instances.map(() => [YELLOW_RGB, OPAQUE]));
    });

    test("a frame whose glyphs do not fit beside the last frame's empties the full atlas and builds again, placing all of its own", () => {
        const builder = new UiGpuInstanceBuilder(new UiGlyphAtlas(SMALL_ATLAS_SIDE_PX, SMALL_ATLAS_SIDE_PX));
        const glyphs = new PixelFontGlyphSource();
        built(listOf(list => text(list, letters(GLYPHS_PER_FRAME, CODE_A), 0, 0, TextColor.RED)), builder, glyphs);
        expect(builder.atlas.evictions).toBe(NO_EVICTIONS);
        const second = built(listOf(list => text(list, letters(GLYPHS_PER_FRAME, CODE_A_UPPER), 0, 0, TextColor.RED)), builder, glyphs);
        expect([builder.atlas.evictions, builder.atlas.glyphCount, second.instances.length]).toEqual([ONE_EVICTION, GLYPHS_PER_FRAME, GLYPHS_PER_FRAME]);
        const mirror = new UiGpuAtlasMirror().mirror(builder.atlas);
        expect(second.instances.map(instance => texelsUnder(mirror, instance))).toEqual(
            [...letters(GLYPHS_PER_FRAME, CODE_A_UPPER)].map(glyph => [...glyphs.coverage(glyph.codePointAt(0)!, UNIT_WIDTH_PX, UNIT_HEIGHT_PX)]));
    });
});
