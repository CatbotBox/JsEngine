import {describe, expect, test} from "../../testing/harness";
import {ClippedLine} from "./uiLineClip";
import {UiLineWalk} from "./uiLineWalk";
import {DEFAULT_LINE_THICKNESS, UI_LINE_FLOATS, UI_LINE_X1, UiLines} from "./uiLines";
import {TextColor} from "../../rendering/textColor";

const LEFT = 0, TOP = 0, RIGHT = 10, BOTTOM = 10;
const GROWN_LINES = 40;
const THICK = 3;

function walked(x0: number, y0: number, x1: number, y1: number): [number, number][] {
    const walk = new UiLineWalk().begin(x0, y0, x1, y1);
    const cells: [number, number][] = [];
    while (walk.next()) cells.push([walk.x, walk.y]);
    return cells;
}

function clipped(x0: number, y0: number, x1: number, y1: number): number[] | undefined {
    const out = new ClippedLine();
    return out.clip(x0, y0, x1, y1, LEFT, TOP, RIGHT, BOTTOM) ? [out.x0, out.y0, out.x1, out.y1] : undefined;
}

describe("line walks", () => {
    test("visit every cell from the first endpoint's to the last's, one step at a time", () => {
        expect(walked(0, 0, 3, 0)).toEqual([[0, 0], [1, 0], [2, 0], [3, 0]]);
        expect(walked(2.7, 3.2, 2.1, 0.9)).toEqual([[2, 3], [2, 2], [2, 1], [2, 0]]);
        expect(walked(0, 0, 3, 3)).toEqual([[0, 0], [1, 1], [2, 2], [3, 3]]);
        expect(walked(1, 1, 1, 1)).toEqual([[1, 1]]);
        const shallow = walked(0, 0, 6, 2);
        expect(shallow[0]).toEqual([0, 0]);
        expect(shallow[shallow.length - 1]).toEqual([6, 2]);
        expect(shallow.every(([x, y], index) => index === 0 || (Math.abs(x - shallow[index - 1][0]) <= 1 && Math.abs(y - shallow[index - 1][1]) <= 1))).toBe(true);
    });
});

describe("line clipping", () => {
    test("keeps a line inside, trims one crossing the edges and drops one that misses or is not finite", () => {
        expect(clipped(1, 1, 5, 5)).toEqual([1, 1, 5, 5]);
        expect(clipped(-5, 5, 15, 5)).toEqual([0, 5, 10, 5]);
        expect(clipped(5, -10, 5, 20)).toEqual([5, 0, 5, 10]);
        expect(clipped(-5, -5, -1, 20)).toBeUndefined();
        expect(clipped(11, 0, 20, 0)).toBeUndefined();
        expect(clipped(Number.NaN, 0, 5, 5)).toBeUndefined();
        expect(clipped(0, Infinity, 5, 5)).toBeUndefined();
    });
});

describe("UiLines", () => {
    test("collects lines and polylines with their colour and a thickness of at least one, and grows past its first capacity", () => {
        const lines = new UiLines();
        lines.line(0, 0, 1, 1, TextColor.RED);
        lines.polyline([0, 2, 4], [0, 2, 0], TextColor.GREEN, THICK);
        lines.line(0, 0, 1, 1, TextColor.BLUE, 0);
        expect(lines.count).toBe(4);
        expect([...lines.colors.subarray(0, lines.count)]).toEqual([TextColor.RED, TextColor.GREEN, TextColor.GREEN, TextColor.BLUE].map(Number));
        expect([...lines.thicknesses.subarray(0, lines.count)]).toEqual([DEFAULT_LINE_THICKNESS, THICK, THICK, DEFAULT_LINE_THICKNESS]);
        expect(lines.points[UI_LINE_FLOATS * 2 + UI_LINE_X1]).toBe(4);
        for (let line = 0; line < GROWN_LINES; line++) lines.line(line, 0, line, 1, TextColor.WHITE);
        expect(lines.count).toBe(GROWN_LINES + 4);
        expect(lines.points[(GROWN_LINES + 3) * UI_LINE_FLOATS + UI_LINE_X1]).toBe(GROWN_LINES - 1);
        lines.clear();
        expect(lines.count).toBe(0);
    });
});
