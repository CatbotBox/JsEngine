import {describe, expect, test} from "../../../engine/testing/harness";
import {TextColor} from "../../../engine/rendering/textColor";
import {DEFAULT_TEXT_FOREGROUND_RGB, resolveTextColorRgb} from "../../../engine/rendering/textColorPalette";
import {PixelFontGlyphSource} from "../../../engine/rendering/text/pixelFontGlyphSource";
import {ClippedLine} from "../../../engine/ui/lines/uiLineClip";
import {UiLines} from "../../../engine/ui/lines/uiLines";
import {UiLinesPainter} from "../../../engine/ui/lines/uiLinesPainter";
import {UiDrawList} from "../../../engine/ui/node/uiDrawList";
import type {UiDrawPainter} from "../../../engine/ui/node/uiDrawList";
import {SnappedUiRect} from "../../../engine/ui/node/uiSnapping";
import {uiLineBrushBox, uiLineBrushPx} from "../../pixels/uiLineBrush";
import {UiLinesPixelPainter} from "../../pixels/uiLinesPixelPainter";
import {uiGpuBuilderForPixelsWorld} from "../testing/uiGpuFrameCapture";
import {decodedRgbOf, decodeUiGpuInstance} from "../testing/uiGpuReferenceRaster";
import type {DecodedUiGpuInstance} from "../testing/uiGpuReferenceRaster";
import {UiWorldViewGpuPainter} from "../uiWorldViewGpuPainter";
import {UiGpuInstanceBuilder} from "./uiGpuInstanceBuilder";
import {UI_GPU_FILL, UI_GPU_LINE, UI_GPU_NO_EDGES, UiGpuInstances} from "./uiGpuInstances";
import {uiLineBrushCentrePx, uiLineCapsuleWidthPx, UiLinesGpuEncoder} from "./uiLinesGpuEncoder";

const WIDTH_PX = 320, HEIGHT_PX = 160;
const PIXELS_PER_SCREEN_UNIT_X = 8;
const UNIT_WIDTH_PX = 8, UNIT_HEIGHT_PX = 16;
const UNSCALED = 1;
const ZOOMED = 2;
const LINES_UNITS = {width: 20, height: 8};
const LINES_AT = {x: 2, y: 1};
const FAR_AWAY_UNITS = 10000;
const THICK = 3;
const ZOOMED_THICK_BRUSH_PX = 6;
const NOTHING = 0;
const BRUSHES_PX = [1, 2, 3, 6];
const DIAGONAL_PX = 5;
const STEEP_SPAN_X_PX = 1, STEEP_SPAN_Y_PX = 3;
const STRAIGHT_SPAN_PX = 7;
const OPAQUE = 1;
const EDGE_TEST_VISIBLE = {left: 10, top: 10, right: 30, bottom: 30};
const EDGE_TEST_THICKNESSES = [1, 2, 3, 4, 5, 6];
const EDGE_TEST_LINES: readonly (readonly [number, number, number, number])[] = [
    [30, 12, 30, 20], [12, 30, 20, 30], [10, 12, 10, 20], [12, 10, 20, 10], [29.6, 12, 29.6, 20], [12, 29.99, 20, 29.99],
    [25, 25, 30, 30], [30, 30, 30, 30], [10, 10, 10, 10], [20.5, 20.5, 26.2, 13.7],
];
const NO_DIRECTION = {x: 0, y: 0};
const RED_RGB = resolveTextColorRgb(TextColor.RED, DEFAULT_TEXT_FOREGROUND_RGB);
const CELL_GLYPHS = new PixelFontGlyphSource();
const GPU_WORLD_VIEW: UiDrawPainter = Object.create(UiWorldViewGpuPainter.prototype);
const LINES_AREA = {
    left: LINES_AT.x * UNIT_WIDTH_PX, top: LINES_AT.y * UNIT_HEIGHT_PX,
    right: (LINES_AT.x + LINES_UNITS.width) * UNIT_WIDTH_PX, bottom: (LINES_AT.y + LINES_UNITS.height) * UNIT_HEIGHT_PX,
};

class OtherBackendLinesPainter extends UiLinesPainter<undefined> {
    public constructor() {
        super(new UiLines());
    }

    public drawLine(): void {
    }
}

function linesPainter(draw: (lines: UiLines) => void): UiLinesPixelPainter {
    const lines = new UiLines();
    draw(lines);
    const painter = new UiLinesPixelPainter(lines);
    painter.placeContent(LINES_UNITS.width, LINES_UNITS.height);
    return painter;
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

function paintedLines(draw: (lines: UiLines) => void, scale: number = UNSCALED, clipUnitsOrNone?: readonly [number, number, number, number]): DecodedUiGpuInstance[] {
    return built(listOf(list => {
        if (clipUnitsOrNone !== undefined) list.clipTo(...clipUnitsOrNone);
        list.paint(LINES_AT.x, LINES_AT.y, LINES_UNITS.width, LINES_UNITS.height, linesPainter(draw));
    }, scale));
}

function built(list: UiDrawList): DecodedUiGpuInstance[] {
    const instances = new UiGpuInstanceBuilder().build(list, WIDTH_PX, HEIGHT_PX, PIXELS_PER_SCREEN_UNIT_X, CELL_GLYPHS);
    return Array.from({length: instances.count}, (_, index) => decodeUiGpuInstance(instances.words, index));
}

function areaPx(xUnits: number, yUnits: number): {readonly x: number, readonly y: number} {
    return {x: LINES_AREA.left + xUnits * UNIT_WIDTH_PX, y: LINES_AREA.top + yUnits * UNIT_HEIGHT_PX};
}

describe("UiGpuInstanceBuilder with lines", () => {
    test("a one-pixel line is one opaque line instance from the centre of its first walked pixel to its last's, boxed by its capsule and a pixel more and clipped to its area", () => {
        const [line] = paintedLines(lines => lines.line(1, 1, 8, 1, TextColor.RED));
        const from = areaPx(1, 1), to = areaPx(8, 1);
        expect([line.kind, line.edges, line.thicknessPx, line.lineWidthPx]).toEqual([UI_GPU_LINE, UI_GPU_NO_EDGES, 1, 1]);
        expect(line.lineEnds).toEqual({startX: from.x + 0.5, startY: from.y + 0.5, endX: to.x + 0.5, endY: to.y + 0.5});
        expect(line.rect).toEqual({left: from.x - 1, top: from.y - 1, right: to.x + 2, bottom: to.y + 2});
        expect(line.clip).toEqual(LINES_AREA);
        expect([decodedRgbOf(line.color), line.color.a]).toEqual([RED_RGB, OPAQUE]);
    });

    test("the brush is the thickness times the zoomed unit's line pixels, centred where the pixels brush is: a pixel edge for even brushes", () => {
        const [line] = paintedLines(lines => lines.line(0.3, 0.6, 5.9, 2.2, TextColor.RED, THICK), ZOOMED);
        const unitWidthPx = ZOOMED * UNIT_WIDTH_PX, unitHeightPx = ZOOMED * UNIT_HEIGHT_PX, centrePx = uiLineBrushCentrePx(ZOOMED_THICK_BRUSH_PX);
        const left = LINES_AT.x * unitWidthPx, top = LINES_AT.y * unitHeightPx;
        const fromX = Math.floor(left + 0.3 * unitWidthPx), fromY = Math.floor(top + 0.6 * unitHeightPx);
        const toX = Math.floor(left + 5.9 * unitWidthPx), toY = Math.floor(top + 2.2 * unitHeightPx);
        const widthPx = uiLineCapsuleWidthPx(ZOOMED_THICK_BRUSH_PX, toX - fromX, toY - fromY), reachPx = widthPx / 2 + 0.5;
        expect([line.thicknessPx, centrePx]).toEqual([ZOOMED_THICK_BRUSH_PX, 1]);
        expect(line.lineEnds).toEqual({startX: fromX + centrePx, startY: fromY + centrePx, endX: toX + centrePx, endY: toY + centrePx});
        expect(line.lineWidthPx).toBe(Math.fround(widthPx));
        expect(line.rect).toEqual({
            left: Math.floor(fromX + centrePx - reachPx), top: Math.floor(fromY + centrePx - reachPx), right: Math.ceil(toX + centrePx + reachPx), bottom: Math.ceil(toY + centrePx + reachPx),
        });
    });

    test("the capsule is as wide across the line as the pixels brush sweeps: its brush when straight or still, up to the brush and the rest of its pixels on a diagonal", () => {
        expect(BRUSHES_PX.map(brushPx => uiLineCapsuleWidthPx(brushPx, STRAIGHT_SPAN_PX, 0))).toEqual(BRUSHES_PX);
        expect(BRUSHES_PX.map(brushPx => uiLineCapsuleWidthPx(brushPx, 0, -STRAIGHT_SPAN_PX))).toEqual(BRUSHES_PX);
        expect(BRUSHES_PX.map(brushPx => uiLineCapsuleWidthPx(brushPx, 0, 0))).toEqual(BRUSHES_PX);
        BRUSHES_PX.forEach(brushPx => expect(uiLineCapsuleWidthPx(brushPx, DIAGONAL_PX, -DIAGONAL_PX)).toBeCloseTo((2 * brushPx - 1) * Math.SQRT1_2, 10));
        expect(uiLineCapsuleWidthPx(1, STEEP_SPAN_X_PX, STEEP_SPAN_Y_PX)).toBeCloseTo(STEEP_SPAN_Y_PX / Math.hypot(STEEP_SPAN_X_PX, STEEP_SPAN_Y_PX), 10);
    });

    test("a clipped line makes an instance exactly when the pixels brush's box reaches into what it may write, as the pixels painter tests it", () => {
        const visible = new SnappedUiRect().set(EDGE_TEST_VISIBLE.left, EDGE_TEST_VISIBLE.top, EDGE_TEST_VISIBLE.right, EDGE_TEST_VISIBLE.bottom);
        const clipped = new ClippedLine(), box = new SnappedUiRect(), encoder = new UiLinesGpuEncoder(), made: boolean[] = [], reached: boolean[] = [];
        for (const thickness of EDGE_TEST_THICKNESSES) {
            for (const [x0, y0, x1, y1] of EDGE_TEST_LINES) {
                const instances = new UiGpuInstances(), style = {color: TextColor.RED, thickness, deviceUnitsPerUiUnitX: UNIT_WIDTH_PX};
                expect(clipped.clip(x0, y0, x1, y1, visible.left, visible.top, visible.right, visible.bottom)).toBe(true);
                encoder.drawLine(instances, clipped, NO_DIRECTION, style, visible);
                made.push(instances.count > NOTHING);
                reached.push(!uiLineBrushBox(clipped, uiLineBrushPx(style), box).intersect(visible).isEmpty);
            }
        }
        expect(made).toEqual(reached);
        expect([made.includes(true), made.includes(false)]).toEqual([true, true]);
    });

    test("a polyline is one instance per segment in order, each starting where the last ended", () => {
        const segments = paintedLines(lines => lines.polyline([1, 5, 9, 12], [1, 6, 2, 7], TextColor.RED, THICK));
        expect(segments.length).toBe(3);
        expect(segments.slice(1).every((segment, index) => segment.lineEnds.startX === segments[index].lineEnds.endX && segment.lineEnds.startY === segments[index].lineEnds.endY)).toBe(true);
    });

    test("lines go through the shared clipping: one crossing the area's edge stops at it, one outside the area or its clip adds nothing, and a clip narrows the instance clip", () => {
        const [crossing] = paintedLines(lines => {
            lines.line(10, 2, 40, 2, TextColor.RED);
            lines.line(-5, -5, -1, -1, TextColor.RED);
        });
        expect(crossing.lineEnds.endX).toBe(LINES_AREA.right + 0.5);
        expect(crossing.rect.right).toBeGreaterThan(crossing.clip.right);
        expect(paintedLines(lines => lines.line(LINES_UNITS.width, 0, LINES_UNITS.width, LINES_UNITS.height, TextColor.RED)).length).toBe(NOTHING);
        const [narrowed] = paintedLines(lines => lines.line(1, 1, 8, 1, TextColor.RED), UNSCALED, [0, 0, 6, 4]);
        expect(narrowed.clip).toEqual({left: LINES_AREA.left, top: LINES_AREA.top, right: 6 * UNIT_WIDTH_PX, bottom: 4 * UNIT_HEIGHT_PX});
        expect(paintedLines(lines => lines.line(1, 1, 8, 1, TextColor.RED), UNSCALED, [30, 0, 40, 4]).length).toBe(NOTHING);
    });

    test("lines keep their place in the draw list between the commands around them, and a lines painter with no lines adds nothing", () => {
        const kinds = built(listOf(list => {
            list.fillRect(0, 0, 4, 1, TextColor.BLUE);
            list.paint(LINES_AT.x, LINES_AT.y, LINES_UNITS.width, LINES_UNITS.height, linesPainter(lines => {
                lines.line(1, 1, 8, 1, TextColor.RED);
                lines.line(1, 2, 8, 3, TextColor.GREEN);
            }));
            list.paint(LINES_AT.x, LINES_AT.y, LINES_UNITS.width, LINES_UNITS.height, linesPainter(() => undefined));
            list.paint(0, 0, 2, 2, GPU_WORLD_VIEW);
            list.fillRect(0, 0, 4, 1, TextColor.RED);
        })).map(instance => instance.kind);
        expect(kinds).toEqual([UI_GPU_FILL, UI_GPU_LINE, UI_GPU_LINE, UI_GPU_FILL]);
    });

    test("every lines painter is drawn on the gpu, whichever backend made it, so the claim takes it from the CPU pass", () => {
        const pixels = linesPainter(() => undefined), other = new OtherBackendLinesPainter();
        expect([new UiGpuInstanceBuilder().drawsPainter(pixels), new UiGpuInstanceBuilder().drawsPainter(other), uiGpuBuilderForPixelsWorld().drawsPainter(pixels)]).toEqual([true, true, true]);
        expect(new UiGpuInstanceBuilder().drawsPainter(GPU_WORLD_VIEW)).toBe(false);
    });
});
