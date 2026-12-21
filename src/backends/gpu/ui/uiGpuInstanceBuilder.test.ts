import {describe, expect, test} from "../../../engine/testing/harness";
import {WHITE_RGB} from "../../../engine/rendering/packedRgb";
import {TextColor} from "../../../engine/rendering/textColor";
import {DEFAULT_TEXT_BACKGROUND_RGB, DEFAULT_TEXT_FOREGROUND_RGB, resolveTextColorRgb} from "../../../engine/rendering/textColorPalette";
import {UiDrawList} from "../../../engine/ui/node/uiDrawList";
import type {UiDrawPainter} from "../../../engine/ui/node/uiDrawList";
import type {SnappedUiRect} from "../../../engine/ui/node/uiSnapping";
import {UI_PIXEL_DEPTH} from "../../../engine/ui/node/uiPixelPaintTarget";
import type {UiPixelPaintTarget} from "../../../engine/ui/node/uiPixelPaintTarget";
import {RGBA_BYTES_PER_PIXEL} from "../../pixels/pixelFrame";
import {bitmapWorldViewFrame, gpuWorldViewBuilder, gpuWorldViewPainting} from "../testing/uiGpuWorldViews";
import {RecordingWorldViewSource} from "../../../engine/testing/worldViewScene";
import {SpriteImage} from "../../../engine/rendering/2d/spriteImage";
import {PixelFontGlyphSource} from "../../../engine/rendering/text/pixelFontGlyphSource";
import {decodedRgbOf, decodeUiGpuInstance} from "../testing/uiGpuReferenceRaster";
import type {DecodedUiGpuInstance} from "../testing/uiGpuReferenceRaster";
import {UiGlyphAtlas} from "./uiGlyphAtlas";
import type {UiGpuTextureSource} from "./uiGpuBatches";
import {UiGpuInstanceBuilder} from "./uiGpuInstanceBuilder";
import type {UiGpuPainterEncoder, UiGpuViewSink} from "./uiGpuPainterEncoders";
import {UI_GPU_ALL_EDGES, UI_GPU_FILL, UI_GPU_GLYPH, UI_GPU_IMAGE, UI_GPU_NO_EDGES, UI_GPU_OUTLINE, UI_GPU_ROUNDED_FILL, UI_GPU_WORLD_VIEW} from "./uiGpuInstances";

const WIDTH_PX = 320, HEIGHT_PX = 160;
const PIXELS_PER_SCREEN_UNIT_X = 8;
const UNSCALED = 1;
const ZOOMED = 1.5, ZOOMED_UNIT_WIDTH_PX = 12, ZOOMED_UNIT_HEIGHT_PX = 24;
const UNSNAPPED = 1.4, UNSNAPPED_UNIT_WIDTH_PX = 11;
const WHOLE_SCREEN = {left: 0, top: 0, right: WIDTH_PX, bottom: HEIGHT_PX};
const OPAQUE = 1;
const ROUNDED = 1;
const FAR_AWAY_UNITS = 10000;
const SMALLEST_EDGE_PX = -32768, LARGEST_EDGE_PX = 32767;
const NOTHING = 0;
const BLUE_RGB = resolveTextColorRgb(TextColor.BLUE, DEFAULT_TEXT_BACKGROUND_RGB);
const RED_RGB = resolveTextColorRgb(TextColor.RED, DEFAULT_TEXT_FOREGROUND_RGB);
const CELL_GLYPHS = new PixelFontGlyphSource();
const VIEW_FRAME_SIDE_PX = 8;
const VIEW_TEXTURE: UiGpuTextureSource = {sizeX: VIEW_FRAME_SIDE_PX, sizeY: VIEW_FRAME_SIDE_PX, rgba: new Uint8Array(VIEW_FRAME_SIDE_PX * VIEW_FRAME_SIDE_PX * RGBA_BYTES_PER_PIXEL)};

class TakingEncoder implements UiGpuPainterEncoder {
    public readonly offered: UiDrawPainter[] = [];

    public constructor(private readonly _takenOrNone: UiDrawPainter | undefined) {
    }

    public place(painter: UiDrawPainter, area: SnappedUiRect, clip: SnappedUiRect, sink: UiGpuViewSink): boolean {
        this.offered.push(painter);
        if (painter !== this._takenOrNone) return false;
        sink.placeViewTexture(VIEW_TEXTURE, VIEW_FRAME_SIDE_PX, VIEW_FRAME_SIDE_PX, area, clip);
        return true;
    }
}

function shownWorldView(): UiDrawPainter {
    const source = new RecordingWorldViewSource();
    source.present(bitmapWorldViewFrame(VIEW_FRAME_SIDE_PX, VIEW_FRAME_SIDE_PX));
    return gpuWorldViewPainting(source).painter;
}

function listOf(draw: (list: UiDrawList) => void, scale: number = UNSCALED): UiDrawList {
    const list = new UiDrawList();
    list.clear();
    list.beginRoot(scale);
    list.clipTo(0, 0, FAR_AWAY_UNITS, FAR_AWAY_UNITS);
    draw(list);
    list.finish();
    return list;
}

function builtWith(builder: UiGpuInstanceBuilder, list: UiDrawList): DecodedUiGpuInstance[] {
    const instances = builder.build(list, WIDTH_PX, HEIGHT_PX, PIXELS_PER_SCREEN_UNIT_X, CELL_GLYPHS);
    return Array.from({length: instances.count}, (_, index) => decodeUiGpuInstance(instances.words, index));
}

function built(list: UiDrawList): DecodedUiGpuInstance[] {
    return builtWith(new UiGpuInstanceBuilder(), list);
}

function outlinesOf(list: UiDrawList): {rect: DecodedUiGpuInstance["rect"], thicknessPx: number, outerRadiusPx: number, innerRadiusPx: number}[] {
    return built(list).map(({rect, thicknessPx, outerRadiusPx, innerRadiusPx}) => ({rect, thicknessPx, outerRadiusPx, innerRadiusPx}));
}

const PAINTER: UiDrawPainter<UiPixelPaintTarget> = {paint: (target, area) => target.blendRgb(area.top * target.widthPx + area.left, UI_PIXEL_DEPTH, RED_RGB, OPAQUE)};
const OTHER_PAINTER: UiDrawPainter<UiPixelPaintTarget> = {paint: PAINTER.paint};

describe("UiGpuInstanceBuilder", () => {
    test("a square fill is one opaque fill instance on its snapped whole-pixel rect, clipped to its clip clamped to the framebuffer", () => {
        const [fill] = built(listOf(list => {
            list.clipTo(-1, -1, 100, 100);
            list.fillRect(1.25, 0.5, 2.5, 1, TextColor.BLUE);
        }));
        expect(fill.kind).toBe(UI_GPU_FILL);
        expect(fill.edges).toBe(UI_GPU_NO_EDGES);
        expect(fill.rect).toEqual({left: 10, top: 8, right: 30, bottom: 24});
        expect(fill.clip).toEqual(WHOLE_SCREEN);
        expect(decodedRgbOf(fill.color)).toBe(BLUE_RGB);
        expect(fill.color.a).toBe(OPAQUE);
    });

    test("a clip snaps to whole pixels with the command's unit, and a fill that misses its clip or the framebuffer adds nothing", () => {
        const [clipped] = built(listOf(list => {
            list.clipTo(1.4, 0.3, 3.6, 0.8);
            list.fillRect(0, 0, 10, 2, TextColor.BLUE);
        }));
        expect(clipped.clip).toEqual({left: 11, top: 5, right: 29, bottom: 13});
        expect(built(listOf(list => {
            list.clipTo(0, 0, 2, 1);
            list.fillRect(3, 0, 1, 1, TextColor.BLUE);
            list.clipTo(50, 0, 60, 1);
            list.fillRect(50, 0, 1, 1, TextColor.BLUE);
            list.clipTo(2, 0, 2, 1);
            list.fillRect(0, 0, 4, 1, TextColor.BLUE);
        })).length).toBe(NOTHING);
    });

    test("each scale slot snaps with its own whole-pixel unit width, so a zoomed subtree's rects and clips use the zoomed unit", () => {
        const [zoomed] = built(listOf(list => list.fillRect(1, 1, 2, 1, TextColor.BLUE), ZOOMED));
        expect(zoomed.rect).toEqual({left: ZOOMED_UNIT_WIDTH_PX, top: ZOOMED_UNIT_HEIGHT_PX, right: 3 * ZOOMED_UNIT_WIDTH_PX, bottom: 2 * ZOOMED_UNIT_HEIGHT_PX});
        const mixed = built(listOf(list => {
            list.fillRect(1, 0, 1, 1, TextColor.BLUE);
            list.useScale(UNSNAPPED);
            list.clipTo(0, 0, 3, 1);
            list.fillRect(1, 0, 1, 1, TextColor.BLUE);
        }));
        expect(mixed.map(instance => instance.rect.left)).toEqual([PIXELS_PER_SCREEN_UNIT_X, UNSNAPPED_UNIT_WIDTH_PX]);
        expect(mixed[1].clip.right).toBe(3 * UNSNAPPED_UNIT_WIDTH_PX);
    });

    test("a fill takes the default background and a border or caret the default foreground when their colour is the default", () => {
        const [fill, border, caret] = built(listOf(list => {
            list.fillRect(0, 0, 2, 2, TextColor.DEFAULT);
            list.border(0, 0, 2, 2, "single", TextColor.DEFAULT);
            list.caret(4, 0, TextColor.DEFAULT);
        }));
        expect([decodedRgbOf(fill.color), decodedRgbOf(border.color), decodedRgbOf(caret.color)]).toEqual([DEFAULT_TEXT_BACKGROUND_RGB, DEFAULT_TEXT_FOREGROUND_RGB, DEFAULT_TEXT_FOREGROUND_RGB]);
    });

    test("a caret is a one-pixel-wide fill a unit tall at its column's left edge, in its colour", () => {
        const [caret] = built(listOf(list => list.caret(3, 2, TextColor.RED)));
        expect([caret.kind, caret.rect]).toEqual([UI_GPU_FILL, {left: 24, top: 32, right: 25, bottom: 48}]);
        expect(decodedRgbOf(caret.color)).toBe(RED_RGB);
    });

    test("a rounded fill carries its corner radius in pixels, clamped to half its shorter side", () => {
        const [wide, small] = built(listOf(list => {
            list.fillRect(0, 0, 4, 2, TextColor.BLUE, ROUNDED);
            list.fillRect(5, 0, 1, 1, TextColor.BLUE, ROUNDED);
        }));
        expect([wide.kind, wide.outerRadiusPx]).toEqual([UI_GPU_ROUNDED_FILL, PIXELS_PER_SCREEN_UNIT_X]);
        expect([small.kind, small.outerRadiusPx]).toEqual([UI_GPU_ROUNDED_FILL, PIXELS_PER_SCREEN_UNIT_X / 2]);
    });

    test("a single border is one one-pixel outline centred in the edge cells, a thick one two pixels wide, on all four edges", () => {
        expect(outlinesOf(listOf(list => list.border(0, 0, 4, 2, "single", TextColor.RED)))).toEqual([
            {rect: {left: 3, top: 7, right: 29, bottom: 25}, thicknessPx: 1, outerRadiusPx: 0, innerRadiusPx: 0},
        ]);
        const [thick] = built(listOf(list => list.border(0, 0, 4, 2, "thick", TextColor.RED)));
        expect([thick.kind, thick.edges, thick.rect, thick.thicknessPx]).toEqual([UI_GPU_OUTLINE, UI_GPU_ALL_EDGES, {left: 3, top: 7, right: 29, bottom: 25}, 2]);
    });

    test("a double border is two one-pixel outlines in order, the inner one three lines in, and a rect too small for the inner one keeps only the outer", () => {
        expect(outlinesOf(listOf(list => list.border(0, 0, 4, 2, "double", TextColor.RED))).map(outline => outline.rect)).toEqual([
            {left: 2, top: 6, right: 30, bottom: 26},
            {left: 5, top: 9, right: 27, bottom: 23},
        ]);
        expect(built(listOf(list => list.border(0, 0, 1, 1, "double", TextColor.RED))).map(outline => outline.rect)).toEqual([{left: 2, top: 6, right: 6, bottom: 10}]);
    });

    test("a rounded border's outer radius loses the inset and its inner radius the thickness, and a zoomed unit thickens the line", () => {
        expect(outlinesOf(listOf(list => list.border(0, 0, 4, 2, "single", TextColor.RED, ROUNDED)))).toEqual([
            {rect: {left: 3, top: 7, right: 29, bottom: 25}, thicknessPx: 1, outerRadiusPx: 5, innerRadiusPx: 4},
        ]);
        const [zoomed] = outlinesOf(listOf(list => list.border(0, 0, 4, 2, "single", TextColor.RED), ZOOMED * ZOOMED));
        expect(zoomed.thicknessPx).toBe(2);
    });

    test("a border of style none or on an empty rect adds nothing", () => {
        expect(built(listOf(list => {
            list.border(0, 0, 4, 2, "none", TextColor.RED);
            list.border(0, 0, 0, 2, "single", TextColor.RED);
        })).length).toBe(NOTHING);
    });

    test("instances follow the draw list's order, images, painters and world views among them", () => {
        const kinds = builtWith(gpuWorldViewBuilder(), listOf(list => {
            list.fillRect(0, 0, 4, 1, TextColor.BLUE);
            list.beginText(0, 0, TextColor.RED);
            list.addGlyph("a".codePointAt(0)!, 1);
            list.border(0, 0, 4, 2, "single", TextColor.RED);
            list.image(0, 0, SpriteImage.solid(2, 2, BLUE_RGB), WHITE_RGB, OPAQUE);
            list.paint(0, 0, 2, 2, PAINTER);
            list.paint(0, 0, 2, 2, shownWorldView());
            list.fillRect(0, 0, 4, 1, TextColor.RED, ROUNDED);
            list.caret(1, 0, TextColor.RED);
        })).map(instance => instance.kind);
        expect(kinds).toEqual([UI_GPU_FILL, UI_GPU_GLYPH, UI_GPU_OUTLINE, UI_GPU_IMAGE, UI_GPU_IMAGE, UI_GPU_WORLD_VIEW, UI_GPU_ROUNDED_FILL, UI_GPU_FILL]);
    });

    test("the first painter encoder that takes a painter places it ahead of the built-in painters, the others are not offered it, and a painter none takes falls back to them", () => {
        const first = new TakingEncoder(PAINTER), second = new TakingEncoder(undefined);
        const kinds = builtWith(new UiGpuInstanceBuilder(new UiGlyphAtlas(), {encoders: [first, second]}), listOf(list => {
            list.paint(0, 0, 2, 2, PAINTER);
            list.paint(0, 0, 2, 2, OTHER_PAINTER);
        })).map(instance => instance.kind);
        expect(kinds).toEqual([UI_GPU_WORLD_VIEW, UI_GPU_IMAGE]);
        expect([first.offered, second.offered]).toEqual([[PAINTER, OTHER_PAINTER], [OTHER_PAINTER]]);
    });

    test("a world view is placed only by a builder given the world view encoder", () => {
        expect(built(listOf(list => list.paint(0, 0, 2, 2, shownWorldView()))).length).toBe(NOTHING);
        expect(builtWith(gpuWorldViewBuilder(), listOf(list => list.paint(0, 0, 2, 2, shownWorldView()))).map(instance => instance.kind)).toEqual([UI_GPU_WORLD_VIEW]);
    });

    test("rect edges beyond the 16-bit range clamp to it, keeping what the framebuffer shows", () => {
        const [far] = built(listOf(list => {
            list.clipTo(-FAR_AWAY_UNITS, -FAR_AWAY_UNITS, FAR_AWAY_UNITS, FAR_AWAY_UNITS);
            list.fillRect(-FAR_AWAY_UNITS, -FAR_AWAY_UNITS, 2 * FAR_AWAY_UNITS, 2 * FAR_AWAY_UNITS, TextColor.BLUE);
        }));
        expect(far.rect).toEqual({left: SMALLEST_EDGE_PX, top: SMALLEST_EDGE_PX, right: LARGEST_EDGE_PX, bottom: LARGEST_EDGE_PX});
        expect(far.clip).toEqual(WHOLE_SCREEN);
    });

    test("building again starts from an empty list, and more instances than the first capacity grow it", () => {
        const builder = new UiGpuInstanceBuilder();
        const many = listOf(list => {
            for (let index = 0; index < 1000; index++) list.fillRect(index % 40, 0, 1, 1, TextColor.BLUE);
        });
        expect(builder.build(many, WIDTH_PX, HEIGHT_PX, PIXELS_PER_SCREEN_UNIT_X, CELL_GLYPHS).count).toBe(1000);
        expect(builder.build(listOf(list => list.fillRect(0, 0, 1, 1, TextColor.BLUE)), WIDTH_PX, HEIGHT_PX, PIXELS_PER_SCREEN_UNIT_X, CELL_GLYPHS).count).toBe(1);
    });
});
