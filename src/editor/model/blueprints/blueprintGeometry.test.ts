import {describe, expect, test} from "../../../engine/testing/harness";
import {boundsOf, polylineDistance, rectBetween, rectContains, rectsIntersect, scaledDistance, scaledSegmentDistance} from "./blueprintGeometry";

const UNIT_SCALE = {x: 1, y: 1};
const CELL_SCALE = {x: 0.1, y: 0.05};

describe("blueprint canvas geometry", () => {
    test("a rect between two corners is normalised, and contains and intersects include edges", () => {
        const rect = rectBetween({x: 10, y: 5}, {x: 0, y: 15});
        expect(rect).toEqual({x: 0, y: 5, width: 10, height: 10});
        expect([rectContains(rect, {x: 10, y: 15}), rectContains(rect, {x: 11, y: 15})]).toEqual([true, false]);
        expect([rectsIntersect(rect, {x: 10, y: 0, width: 5, height: 5}), rectsIntersect(rect, {x: 11, y: 0, width: 5, height: 5})]).toEqual([true, false]);
        expect([boundsOf([rect, {x: -5, y: 0, width: 1, height: 1}]), boundsOf([])]).toEqual([{x: -5, y: 0, width: 15, height: 15}, undefined]);
    });

    test("distances are measured in UI units, so cells and pixels each get their own reach", () => {
        expect(scaledDistance(CELL_SCALE, {x: 0, y: 0}, {x: 30, y: 40})).toBeCloseTo(Math.hypot(3, 2), 6);
        expect(scaledSegmentDistance(UNIT_SCALE, {x: 5, y: 3}, {x: 0, y: 0}, {x: 10, y: 0})).toBe(3);
        expect(scaledSegmentDistance(UNIT_SCALE, {x: 13, y: 4}, {x: 0, y: 0}, {x: 10, y: 0})).toBe(5);
        expect(scaledSegmentDistance(UNIT_SCALE, {x: 3, y: 4}, {x: 0, y: 0}, {x: 0, y: 0})).toBe(5);
        expect(polylineDistance(UNIT_SCALE, {x: 10, y: 6}, {xs: [0, 10, 10], ys: [0, 0, 10]})).toBe(0);
    });
});
