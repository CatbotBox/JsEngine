import {describe, expect, test} from "../../engine/testing/harness";
import {TextColor} from "../../engine/rendering/textColor";
import {createLinesScene} from "../../engine/testing/uiLinesScene";
import type {ShownSize} from "../../engine/testing/worldViewScene";
import type {UiLines} from "../../engine/ui/lines/uiLines";
import type {CellFrame} from "./cellFrame";
import {cellAt, CellScene, screenArea} from "./testing/cellScene";
import {CELLS_UI_PASSES} from "./uiCellPassSystem";
import {cellLineGlyph} from "./uiLinesCellPainter";
import {CELLS_UI_LINES_PASSES} from "./uiLinesCellPassSystem";

const LINES_UNITS: ShownSize = {width: 20, height: 10};

function render(draw: (lines: UiLines) => void, panelUnits: ShownSize = LINES_UNITS): CellFrame {
    const scene = new CellScene(30, 12, [], [...CELLS_UI_PASSES, ...CELLS_UI_LINES_PASSES]);
    draw(createLinesScene(scene.entityManager, LINES_UNITS, panelUnits));
    return scene.settle();
}

describe("UiLines on the cells backend", () => {
    test("steps through the cells a line crosses with a box glyph for its slope, in its colour", () => {
        const frame = render(lines => {
            lines.line(1, 1, 8, 1, TextColor.RED);
            lines.line(12, 2, 12, 6, TextColor.GREEN);
            lines.line(14, 2, 18, 4, TextColor.YELLOW);
        });
        expect(screenArea(frame, 0, 1, 20, 6)).toEqual([
            " ────────           ",
            "            │ ╲     ",
            "            │  ╲╲   ",
            "            │    ╲╲ ",
            "            │       ",
            "            │       ",
        ]);
        expect([cellAt(frame, 4, 1), cellAt(frame, 12, 3), cellAt(frame, 18, 4)].map(cell => cell.foreground)).toEqual([TextColor.RED, TextColor.GREEN, TextColor.YELLOW]);
    });

    test("picks the glyph from the slope as it looks on screen, where a cell is twice as tall as wide", () => {
        expect([{x: 6, y: 1}, {x: 2, y: 1}, {x: 2, y: -1}, {x: 1, y: 4}].map(slope => String.fromCodePoint(cellLineGlyph(slope))).join("")).toBe("─╲╱│");
    });

    test("is clipped by its node's clip rect", () => {
        expect(screenArea(render(lines => lines.line(0, 3, 19, 3, TextColor.WHITE), {width: 6, height: 10}), 0, 3, 8, 1)).toEqual(["──────  "]);
    });
});
