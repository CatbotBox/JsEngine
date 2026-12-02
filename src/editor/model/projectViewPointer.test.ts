import {describe, expect, test} from "../../engine/testing/harness";
import {CELL_SCREEN_UNIT} from "./projectWorldFrames";
import type {ProjectWorldSurface} from "./projectWorldFrames";
import {projectPointerPosition, projectViewArea, viewContainsPointer} from "./projectViewPointer";
import type {ScreenBox} from "./projectViewPointer";

const VIEW: ScreenBox = {left: 10, top: 5, right: 50, bottom: 25};
const CLIPPED: ScreenBox = {left: 10, top: 5, right: 30, bottom: 25};
const CELLS: ProjectWorldSurface = {kind: "cells", columns: 40, rows: 20};
const PIXELS: ProjectWorldSurface = {kind: "pixels", widthPx: 320, heightPx: 160};
const PROJECT_PIXEL_UNIT = {x: 4, y: 8};

describe("project view pointer mapping (app screen units to the project's screen units)", () => {
    test("cells: a view as many cells wide as the project's surface maps one to one from its corner, fractions kept", () => {
        const area = projectViewArea(VIEW, VIEW, CELLS, CELL_SCREEN_UNIT);
        expect([area.columns, area.rows]).toEqual([40, 20]);
        expect(projectPointerPosition(area, 30, 15)).toEqual({x: 20, y: 10});
        expect(projectPointerPosition(area, 30.5, 5.25)).toEqual({x: 20.5, y: 0.25});
    });

    test("pixels: the surface's pixels divided by the project's pixels per screen unit set how many project units the view spans", () => {
        const area = projectViewArea(VIEW, VIEW, PIXELS, PROJECT_PIXEL_UNIT);
        expect([area.columns, area.rows]).toEqual([80, 20]);
        expect(projectPointerPosition(area, 30, 15)).toEqual({x: 40, y: 10});
        expect(projectPointerPosition(area, 10, 5)).toEqual({x: 0, y: 0});
    });

    test("gpu: like pixels once the world reported its screen unit, and every position maps to 0 before it did", () => {
        const unknownUnit = projectViewArea(VIEW, VIEW, PIXELS, undefined);
        expect([unknownUnit.columns, unknownUnit.rows]).toEqual([0, 0]);
        expect(projectPointerPosition(unknownUnit, 30, 15)).toEqual({x: 0, y: 0});
        expect(projectPointerPosition(projectViewArea(VIEW, VIEW, PIXELS, PROJECT_PIXEL_UNIT), 50, 25)).toEqual({x: 80, y: 20});
    });

    test("positions outside the view keep mapping (a captured drag) and a hidden view maps everything to 0", () => {
        const area = projectViewArea(VIEW, VIEW, CELLS, CELL_SCREEN_UNIT);
        expect(projectPointerPosition(area, 5, 30)).toEqual({x: -5, y: 25});
        const hidden = projectViewArea({left: 10, top: 5, right: 10, bottom: 5}, VIEW, {kind: "cells", columns: 0, rows: 0}, CELL_SCREEN_UNIT);
        expect(projectPointerPosition(hidden, 30, 15)).toEqual({x: 0, y: 0});
    });

    test("the pointer is over the view only inside its visible, clipped part", () => {
        const area = projectViewArea(VIEW, CLIPPED, CELLS, CELL_SCREEN_UNIT);
        expect(viewContainsPointer(area, 10, 5)).toBe(true);
        expect(viewContainsPointer(area, 29.9, 24.9)).toBe(true);
        expect(viewContainsPointer(area, 30, 15)).toBe(false);
        expect(viewContainsPointer(area, 9.9, 15)).toBe(false);
        expect(viewContainsPointer(area, 20, 25)).toBe(false);
    });
});
