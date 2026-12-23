import {describe, expect, test} from "../../engine/testing/harness";
import {UI_POINTER_SHAPES} from "../../engine/ui/input/uiPointerShape";
import type {CellArea} from "./cellArea";
import {caretClientRect, CSS_CURSOR_OF_SHAPE} from "./domUiHost";

const AREA: CellArea = {left: 10, top: 20, width: 800, height: 400, columns: 80, rows: 20};
describe("DomUiHost caret placement", () => {
    test("a caret rect in screen units maps to client pixels of the cell area", () => {
        expect(caretClientRect({x: 2.5, y: 3, width: 1, height: 1}, AREA)).toEqual({left: 35, top: 80, width: 10, height: 20});
    });

    test("an area with no screen units yet places the caret at its corner with no size", () => {
        expect(caretClientRect({x: 4, y: 2, width: 1, height: 1}, {...AREA, columns: 0, rows: 0})).toEqual({left: AREA.left, top: AREA.top, width: 0, height: 0});
    });

    test("every pointer shape has a CSS cursor", () => {
        expect(UI_POINTER_SHAPES.map(shape => CSS_CURSOR_OF_SHAPE[shape])).toEqual(["default", "text", "pointer", "nwse-resize", "col-resize", "row-resize"]);
    });
});
