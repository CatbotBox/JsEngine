import {describe, expect, test} from "../../engine/testing/harness";
import {TextColor} from "../../engine/rendering/textColor";
import {ClippedLine} from "../../engine/ui/lines/uiLineClip";
import {SnappedUiRect} from "../../engine/ui/node/uiSnapping";
import {uiLineBrushBeforePx, uiLineBrushBox, uiLineBrushPx} from "./uiLineBrush";

const UNIT_WIDTH_PX = 8, ZOOMED_UNIT_WIDTH_PX = 16;
const THICK = 3;
const BRUSHES_PX = [1, 2, 3, 4, 5];
const BEFORE_PX = [0, 0, 1, 1, 2];
const LARGE_FRAME_PX = 100;

function clipped(x0: number, y0: number, x1: number, y1: number): ClippedLine {
    const line = new ClippedLine();
    line.clip(x0, y0, x1, y1, 0, 0, LARGE_FRAME_PX, LARGE_FRAME_PX);
    return line;
}

describe("the line brush", () => {
    test("is the line's thickness times the line pixels of its unit width", () => {
        expect(uiLineBrushPx({color: TextColor.RED, thickness: THICK, deviceUnitsPerUiUnitX: UNIT_WIDTH_PX})).toBe(THICK);
        expect(uiLineBrushPx({color: TextColor.RED, thickness: THICK, deviceUnitsPerUiUnitX: ZOOMED_UNIT_WIDTH_PX})).toBe(2 * THICK);
    });

    test("reaches half its width less a pixel before the walked pixel, rounded down, and the rest from it on", () => {
        expect(BRUSHES_PX.map(uiLineBrushBeforePx)).toEqual(BEFORE_PX);
    });

    test("boxes the walked pixels of both endpoints, whichever way the line runs, grown by the brush", () => {
        const box = new SnappedUiRect();
        expect({...uiLineBrushBox(clipped(10.7, 20.2, 4.1, 30.9), THICK, box)}).toEqual({left: 3, top: 19, right: 12, bottom: 32});
        expect({...uiLineBrushBox(clipped(4.1, 30.9, 10.7, 20.2), 1, box)}).toEqual({left: 4, top: 20, right: 11, bottom: 31});
    });
});
