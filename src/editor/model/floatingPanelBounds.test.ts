import {describe, expect, test} from "../../engine/testing/harness";
import {DEFAULT_FLOATING_PANEL_SIZE, FLOATED_TAB_OFFSET, floatedPanelBounds, keptOnSurface, movedBounds, resizedBounds} from "./floatingPanelBounds";
import type {FloatingPanelPlacement} from "./floatingPanelBounds";

const WHOLE_CELLS: FloatingPanelPlacement = {surface: {width: 80, height: 24}, minimum: {width: 12, height: 5}, step: 1};
const START = {x: 10, y: 4, width: 30, height: 10};

describe("floating panel bounds (kept on the app surface)", () => {
    test("a panel stays inside the surface, at least its minimum and at most the surface, on whole steps", () => {
        expect(keptOnSurface({x: -3.4, y: 30, width: 2, height: 8.6}, WHOLE_CELLS)).toEqual({x: 0, y: 15, width: 12, height: 9});
        expect(keptOnSurface({x: 5, y: 2, width: 200, height: 100}, WHOLE_CELLS)).toEqual({x: 0, y: 0, width: 80, height: 24});
        expect(keptOnSurface({x: 5, y: 2, width: 20, height: 6}, {...WHOLE_CELLS, surface: {width: 10, height: 4}})).toEqual({x: 0, y: 0, width: 10, height: 4});
    });

    test("moving keeps the size and stops at the surface's edges", () => {
        expect(movedBounds(START, 3, -2, WHOLE_CELLS)).toEqual({...START, x: 13, y: 2});
        expect(movedBounds(START, 100, 100, WHOLE_CELLS)).toEqual({...START, x: 50, y: 14});
    });

    test("resizing keeps the corner where it is, stops at the minimum and at the surface's right and bottom edges", () => {
        expect(resizedBounds(START, 5, 2, WHOLE_CELLS)).toEqual({...START, width: 35, height: 12});
        expect(resizedBounds(START, -100, -100, WHOLE_CELLS)).toEqual({...START, width: 12, height: 5});
        expect(resizedBounds(START, 100, 100, WHOLE_CELLS)).toEqual({...START, width: 70, height: 20});
    });

    test("a floated tab starts over its docked stack, shifted, or centred at the default size when the stack is not shown", () => {
        expect(floatedPanelBounds({x: 20, y: 6, width: 30, height: 10}, WHOLE_CELLS)).toEqual({x: 20 + FLOATED_TAB_OFFSET.x, y: 6 + FLOATED_TAB_OFFSET.y, width: 30, height: 10});
        const size = DEFAULT_FLOATING_PANEL_SIZE;
        expect(floatedPanelBounds(undefined, WHOLE_CELLS)).toEqual({x: (80 - size.width) / 2, y: (24 - size.height) / 2, ...size});
    });
});
