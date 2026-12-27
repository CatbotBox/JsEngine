import {describe, expect, test} from "../../../engine/testing/harness";
import {Color} from "../../../engine/rendering/color";
import {TextColor} from "../../../engine/rendering/textColor";
import {resolveTextColorRgb} from "../../../engine/rendering/textColorPalette";
import {ClippedLine} from "../../../engine/ui/lines/uiLineClip";
import {UiLines} from "../../../engine/ui/lines/uiLines";
import {UiLinesPainter} from "../../../engine/ui/lines/uiLinesPainter";
import type {UiDrawList} from "../../../engine/ui/node/uiDrawList";
import {SnappedUiRect} from "../../../engine/ui/node/uiSnapping";
import {uiLineBrushBox, uiLineBrushPx} from "../../pixels/uiLineBrush";
import {builtInstances, drawListOf, edges} from "../testing/uiGpuBuilding";
import {decodedRgbOf} from "../testing/uiGpuReferenceRaster";
import type {DecodedUiGpuInstance} from "../testing/uiGpuReferenceRaster";
import {UI_GPU_FILL, UI_GPU_LINE, UI_GPU_NO_EDGES, UiGpuInstances} from "./uiGpuInstances";
import {uiLineBrushCentrePx, uiLineCapsuleWidthPx, UiLinesGpuEncoder} from "./uiLinesGpuEncoder";

const LINES_AREA = edges(16, 16, 176, 144);
const UNSCALED = 1, DOUBLED = 2;
const EDGE_TEST_LINES: readonly (readonly [number, number, number, number])[] = [
    [30, 12, 30, 20], [12, 30, 20, 30], [10, 12, 10, 20], [12, 10, 20, 10], [29.6, 12, 29.6, 20], [12, 29.99, 20, 29.99],
    [25, 25, 30, 30], [30, 30, 30, 30], [10, 10, 10, 10], [20.5, 20.5, 26.2, 13.7],
];

class AnyBackendLinesPainter extends UiLinesPainter<undefined> {
    public constructor(lines: UiLines) {
        super(lines);
    }

    public drawLine(): void {
    }
}

function paintLines(list: UiDrawList, draw: (lines: UiLines) => void): void {
    const lines = new UiLines(), painter = new AnyBackendLinesPainter(lines);
    draw(lines);
    painter.placeContent(20, 8);
    list.paint(2, 1, 20, 8, painter);
}

function lineInstances(draw: (lines: UiLines) => void, scale: number = UNSCALED, clipUnitsOrNone?: readonly [number, number, number, number]): DecodedUiGpuInstance[] {
    return builtInstances(drawListOf(list => {
        if (clipUnitsOrNone !== undefined) list.clipTo(...clipUnitsOrNone);
        paintLines(list, draw);
    }, scale));
}

describe("UiGpuInstanceBuilder with lines", () => {
    test("a one-pixel line of any backend's painter is one opaque line instance from the centre of its first walked pixel to its last's, boxed by its capsule and a pixel more and clipped to its area", () => {
        const [line] = lineInstances(lines => lines.line(1, 1, 8, 1, TextColor.RED));
        expect([line.kind, line.edges, line.thicknessPx, line.lineWidthPx, decodedRgbOf(line.color), line.color.a]).toEqual([UI_GPU_LINE, UI_GPU_NO_EDGES, 1, 1, resolveTextColorRgb(TextColor.RED, Color.BLACK), 1]);
        expect([line.lineEnds, line.rect, line.clip]).toEqual([{startX: 24.5, startY: 32.5, endX: 80.5, endY: 32.5}, edges(23, 31, 82, 34), LINES_AREA]);
    });

    test("the brush is the thickness times the zoomed unit's line pixels, centred on a pixel edge when it is even", () => {
        const [line] = lineInstances(lines => lines.line(0.3, 0.6, 5.9, 2.2, TextColor.RED, 3), DOUBLED);
        const from = {x: 36, y: 51}, to = {x: 126, y: 102}, brushPx = 6, centrePx = uiLineBrushCentrePx(brushPx);
        const widthPx = uiLineCapsuleWidthPx(brushPx, to.x - from.x, to.y - from.y), reachPx = widthPx / 2 + 0.5;
        expect([line.thicknessPx, centrePx, line.lineWidthPx]).toEqual([brushPx, 1, Math.fround(widthPx)]);
        expect(line.lineEnds).toEqual({startX: from.x + centrePx, startY: from.y + centrePx, endX: to.x + centrePx, endY: to.y + centrePx});
        expect(line.rect).toEqual(edges(Math.floor(from.x + centrePx - reachPx), Math.floor(from.y + centrePx - reachPx), Math.ceil(to.x + centrePx + reachPx), Math.ceil(to.y + centrePx + reachPx)));
    });

    test("the capsule is as wide across the line as the pixels brush sweeps: its brush when straight or still, up to the brush and the rest of its pixels on a diagonal", () => {
        for (const brushPx of [1, 2, 3, 6]) {
            expect([[7, 0], [0, -7], [0, 0]].map(([spanX, spanY]) => uiLineCapsuleWidthPx(brushPx, spanX, spanY))).toEqual([brushPx, brushPx, brushPx]);
            expect(uiLineCapsuleWidthPx(brushPx, 5, -5)).toBeCloseTo((2 * brushPx - 1) * Math.SQRT1_2, 10);
        }
        expect(uiLineCapsuleWidthPx(1, 1, 3)).toBeCloseTo(3 / Math.hypot(1, 3), 10);
    });

    test("a clipped line makes an instance exactly when the pixels brush's box reaches into what it may write, as the pixels painter tests it", () => {
        const visible = new SnappedUiRect().set(10, 10, 30, 30), clipped = new ClippedLine(), encoder = new UiLinesGpuEncoder(), made: boolean[] = [], reached: boolean[] = [];
        for (const thickness of [1, 2, 3, 4, 5, 6]) {
            for (const [x0, y0, x1, y1] of EDGE_TEST_LINES) {
                const instances = new UiGpuInstances(), style = {color: TextColor.RED, thickness, deviceUnitsPerUiUnitX: 8};
                expect(clipped.clip(x0, y0, x1, y1, visible.left, visible.top, visible.right, visible.bottom)).toBe(true);
                encoder.drawLine(instances, clipped, {x: 0, y: 0}, style, visible);
                made.push(instances.count > 0);
                reached.push(!uiLineBrushBox(clipped, uiLineBrushPx(style), new SnappedUiRect()).intersect(visible).isEmpty);
            }
        }
        expect(made).toEqual(reached);
        expect([made.includes(true), made.includes(false)]).toEqual([true, true]);
    });

    test("lines go through the shared clipping: one crossing the area's edge stops at it, one outside the area or its clip adds nothing, and a clip narrows the instance clip", () => {
        const [crossing, ...outside] = lineInstances(lines => {
            lines.line(10, 2, 40, 2, TextColor.RED);
            lines.line(-5, -5, -1, -1, TextColor.RED);
            lines.line(20, 0, 20, 8, TextColor.RED);
        });
        expect([crossing.lineEnds.endX, crossing.rect.right > crossing.clip.right, outside]).toEqual([LINES_AREA.right + 0.5, true, []]);
        const clippedTo = (...clip: readonly [number, number, number, number]) => lineInstances(lines => lines.line(1, 1, 8, 1, TextColor.RED), UNSCALED, clip).map(line => line.clip);
        expect([clippedTo(0, 0, 6, 4), clippedTo(30, 0, 40, 4)]).toEqual([[edges(16, 16, 48, 64)], []]);
    });

    test("a polyline is one instance per segment in order, each starting where the last ended, at its place in the draw list between the commands around it", () => {
        const instances = builtInstances(drawListOf(list => {
            list.fillRect(0, 0, 4, 1, TextColor.BLUE);
            paintLines(list, lines => lines.polyline([1, 5, 9, 12], [1, 6, 2, 7], TextColor.RED, 3));
            paintLines(list, () => undefined);
            list.fillRect(0, 0, 4, 1, TextColor.RED);
        }));
        expect(instances.map(({kind}) => kind)).toEqual([UI_GPU_FILL, UI_GPU_LINE, UI_GPU_LINE, UI_GPU_LINE, UI_GPU_FILL]);
        const [first, second, third] = instances.slice(1).map(({lineEnds}) => lineEnds);
        expect([[second.startX, second.startY], [third.startX, third.startY]]).toEqual([[first.endX, first.endY], [second.endX, second.endY]]);
    });
});
