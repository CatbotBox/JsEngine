import {describe, expect, test} from "../../engine/testing/harness";
import {UI_POINTER_SHAPES} from "../../engine/ui/input/uiPointerShape";
import type {CellArea} from "./cellArea";
import {caretClientRect, CSS_CURSOR_OF_SHAPE} from "./domUiHost";

const AREA: CellArea = {left: 10, top: 20, width: 800, height: 400, columns: 80, rows: 20};
const PX_PER_COLUMN = 10;
const PX_PER_ROW = 20;

function cellsAlong(offset: number, extent: number, cells: number): number {
    return offset * cells / extent;
}

describe("DomUiHost caret placement", () => {
    test("a caret rect in screen units maps to client pixels of the cell area, the inverse of the pointer mapping", () => {
        const rect = caretClientRect({x: 2.5, y: 3, width: 1, height: 1}, AREA);
        expect(rect).toEqual({left: AREA.left + 2.5 * PX_PER_COLUMN, top: AREA.top + 3 * PX_PER_ROW, width: PX_PER_COLUMN, height: PX_PER_ROW});
        expect([cellsAlong(rect.left - AREA.left, AREA.width, AREA.columns), cellsAlong(rect.top - AREA.top, AREA.height, AREA.rows)]).toEqual([2.5, 3]);
    });

    test("an area with no screen units yet places the caret at its corner with no size", () => {
        expect(caretClientRect({x: 4, y: 2, width: 1, height: 1}, {...AREA, columns: 0, rows: 0})).toEqual({left: AREA.left, top: AREA.top, width: 0, height: 0});
    });

    test("every pointer shape has a CSS cursor", () => {
        expect(UI_POINTER_SHAPES.map(shape => CSS_CURSOR_OF_SHAPE[shape])).toEqual(["default", "text", "pointer", "nwse-resize", "col-resize", "row-resize"]);
    });
});
