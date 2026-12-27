import {describe, expect, test} from "../../testing/harness";
import {Color} from "../../rendering/color";
import {TextColor} from "../../rendering/textColor";
import {UiBox} from "../node/uiBox";
import {NO_UI_STATE} from "../node/uiState";
import {SnappedUiRect} from "../node/uiSnapping";
import {boxPaintOf} from "./uiBoxPaint";
import type {UiBoxPaint} from "./uiBoxPaint";
import {UiBoxPaintPainter} from "./uiBoxPaintPainter";
import {placeUiBoxPaint, UI_BOX_PAINT_BOTTOM_EDGE} from "./uiBoxPaintPlacement";
import type {UiBoxPaintSink} from "./uiBoxPaintPlacement";

const FILL_RGB = Color.hex("#203040"), LINE_RGB = Color.hex("#4fa3f7");
const WIDTH_UNITS = 10, HEIGHT_UNITS = 3;
const UNIT_WIDTH_PX = 8;
const AREA = new SnappedUiRect().set(16, 16, 16 + WIDTH_UNITS * UNIT_WIDTH_PX, 16 + HEIGHT_UNITS * 2 * UNIT_WIDTH_PX);
const ROUNDED_UNITS = 1;
const LARGE_ROUNDED_UNITS = 100;
const THICK_PX = 2;
const HALF_OPACITY = 0.5;
const NO_BOX = undefined;

function painterOf(fields: Partial<UiBoxPaint>, box: Partial<UiBox> = {}): UiBoxPaintPainter {
    return new UiBoxPaintPainter().configure(boxPaintOf(fields), Object.assign(new UiBox(), box), NO_UI_STATE, WIDTH_UNITS, HEIGHT_UNITS);
}

function placed(painter: UiBoxPaintPainter): string[] {
    const calls: string[] = [];
    const sink: UiBoxPaintSink = {
        fillBox: (area, radiusPx, rgb, opacity) => calls.push(`fill ${area.left},${area.top},${area.right},${area.bottom} r${radiusPx} ${rgb.toString(16)} ${opacity}`),
        outlineBox: (area, linePx, outerRadiusPx, innerRadiusPx, rgb) => calls.push(`outline ${area.left},${area.top},${area.right},${area.bottom} ${linePx}px r${outerRadiusPx}/${innerRadiusPx} ${rgb.toString(16)}`),
        edgeLines: (area, edges, linePx, rgb) => calls.push(`edges ${edges} ${area.left},${area.top},${area.right},${area.bottom} ${linePx}px ${rgb.toString(16)}`),
    };
    placeUiBoxPaint(painter, AREA, sink);
    return calls;
}

describe("placeUiBoxPaint", () => {
    test("a hairline on every edge is one outline after a fill at its opacity, its inner radius the outer one less the line, and the radius clamped to half the shorter side", () => {
        expect(placed(painterOf({fillColor: TextColor.packedRgb(FILL_RGB), fillOpacity: HALF_OPACITY, hairlineEdges: "all", hairlinePx: THICK_PX, hairlineColor: TextColor.packedRgb(LINE_RGB)}, {cornerRadius: ROUNDED_UNITS}))).toEqual([
            `fill 16,16,96,64 r${UNIT_WIDTH_PX} ${FILL_RGB.toString(16)} ${HALF_OPACITY}`,
            `outline 16,16,96,64 ${THICK_PX}px r${UNIT_WIDTH_PX}/${UNIT_WIDTH_PX - THICK_PX} ${LINE_RGB.toString(16)}`,
        ]);
        expect(placed(painterOf({hairlineEdges: "all", hairlineColor: TextColor.packedRgb(LINE_RGB)}, {cornerRadius: LARGE_ROUNDED_UNITS}))).toEqual([
            `outline 16,16,96,64 1px r24/23 ${LINE_RGB.toString(16)}`,
        ]);
    });

    test("a single hairline edge is edge lines with that edge's bit, square, and nothing else", () => {
        expect(placed(painterOf({hairlineEdges: "bottom", hairlineColor: TextColor.packedRgb(LINE_RGB)}, {cornerRadius: ROUNDED_UNITS}))).toEqual([
            `edges ${UI_BOX_PAINT_BOTTOM_EDGE} 16,16,96,64 1px ${LINE_RGB.toString(16)}`,
        ]);
    });

    test("a hairline without a colour places nothing, and a box without a corner radius is square", () => {
        const painter = new UiBoxPaintPainter().configure(boxPaintOf({hairlineEdges: "all"}), NO_BOX, NO_UI_STATE, WIDTH_UNITS, HEIGHT_UNITS);
        expect([painter.drawsAnything, placed(painter), painter.widthUnits, painter.heightUnits]).toEqual([false, [], WIDTH_UNITS, HEIGHT_UNITS]);
        expect(placed(painterOf({fillColor: TextColor.packedRgb(FILL_RGB)}))).toEqual([`fill 16,16,96,64 r0 ${FILL_RGB.toString(16)} 1`]);
    });
});
