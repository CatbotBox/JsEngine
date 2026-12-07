import {describe, expect, test} from "../../engine/testing/harness";
import type {Entity} from "../../engine/core";
import type {EditorUiLayout, EditorUiNode} from "../editorProtocol";
import {contentBoxOf, flowChildrenOf, gapBandsOf, paddingBandsOf, resizeHandleAt, resizeHandlesOf} from "./uiViewGeometry";
import {fittingZoom, overlayBoxOf, pannedBy, screenPlacementOf, screenUnitsOf, UNZOOMED_PAN, unitsAt, zoomedAbout} from "./uiViewPlacement";

const PANEL = {width: 300, height: 200};
const FRAME = {width: 200, height: 100};
const SCREEN = {width: 40, height: 20};
const POINTER = {x: 120, y: 80};
const DOUBLED = 2;
const PARENT = 1 as Entity;
const CHILD_A = 2 as Entity;
const CHILD_B = 3 as Entity;
const FREE_CHILD = 4 as Entity;
const UNSCALED = 1;
const LAYOUT: EditorUiLayout = {direction: "row", paddingLeft: 1, paddingTop: 2, paddingRight: 3, paddingBottom: 1, gap: 2};
const HANDLE_REACH = 1;

function child(entity: Entity, x: number, placement: EditorUiNode["placement"] = "flow"): EditorUiNode {
    const rect = {x, y: 4, width: 4, height: 3};
    return {entity, parent: PARENT, rect, visible: rect, rootScale: UNSCALED, placement};
}

describe("UI view placement", () => {
    test("the screen is centred in the panel at its zoom, offset by the pan, and maps panel points to screen units", () => {
        const placement = screenPlacementOf(PANEL, FRAME, UNZOOMED_PAN);
        expect(placement).toEqual({left: 50, top: 50, width: 200, height: 100, zoom: 1});
        const units = screenUnitsOf(placement, SCREEN)!;
        expect(unitsAt(units, {x: 50 + 25, y: 50 + 10})).toEqual({x: 5, y: 2});
        expect(overlayBoxOf(units, {x: 2, y: 4, width: 4, height: 2})).toEqual({x: 60, y: 70, width: 20, height: 10});
        expect(screenPlacementOf(PANEL, FRAME, pannedBy(UNZOOMED_PAN, 7, -3))).toEqual({left: 57, top: 47, width: 200, height: 100, zoom: 1});
        expect(screenUnitsOf(placement, {width: 0, height: 20})).toBeUndefined();
    });

    test("zooming about a point keeps the screen unit under it in place, and the fitting zoom fits the frame in the panel", () => {
        const before = screenUnitsOf(screenPlacementOf(PANEL, FRAME, UNZOOMED_PAN), SCREEN)!;
        const zoomed = zoomedAbout(UNZOOMED_PAN, PANEL, FRAME, POINTER, DOUBLED);
        const after = screenUnitsOf(screenPlacementOf(PANEL, FRAME, zoomed), SCREEN)!;
        const under = unitsAt(before, POINTER), stillUnder = unitsAt(after, POINTER);
        expect([zoomed.zoom, stillUnder.x - under.x, stillUnder.y - under.y]).toEqual([DOUBLED, 0, 0]);
        expect(fittingZoom(PANEL, FRAME)).toBe(1.5);
        expect(fittingZoom({width: 100, height: 200}, FRAME)).toBe(0.5);
        expect(fittingZoom(PANEL, {width: 0, height: 0})).toBe(1);
    });
});

describe("UI view guides", () => {
    test("the content box and padding bands come from the container's padding, and gaps lie between its flow children only", () => {
        const parentRect = {x: 0, y: 0, width: 20, height: 10};
        const parent: EditorUiNode = {entity: PARENT, parent: null, rect: parentRect, visible: parentRect, rootScale: UNSCALED, placement: "fixed", layout: LAYOUT};
        expect(contentBoxOf(parentRect, LAYOUT)).toEqual({x: 1, y: 2, width: 16, height: 7});
        expect(paddingBandsOf(parentRect, LAYOUT)).toEqual([
            {x: 0, y: 0, width: 20, height: 2},
            {x: 0, y: 9, width: 20, height: 1},
            {x: 0, y: 2, width: 1, height: 7},
            {x: 17, y: 2, width: 3, height: 7},
        ]);
        const nodes = [parent, child(CHILD_A, 1), child(FREE_CHILD, 12, "free"), child(CHILD_B, 7)];
        const flow = flowChildrenOf(nodes, PARENT);
        expect(flow.map(node => node.entity)).toEqual([CHILD_A, CHILD_B]);
        expect(gapBandsOf(parent, flow)).toEqual([{box: {x: 5, y: 2, width: 2, height: 7}, direction: "row"}]);
        expect(paddingBandsOf(parentRect, {...LAYOUT, paddingLeft: 0, paddingTop: 0, paddingRight: 0, paddingBottom: 0})).toEqual([]);
    });

    test("eight resize handles sit on the corners and edge middles, and the nearest one within reach is picked", () => {
        const handles = resizeHandlesOf({x: 0, y: 0, width: 8, height: 4});
        expect(handles.map(handle => [handle.horizontal, handle.vertical, handle.center.x, handle.center.y])).toEqual([
            ["start", "start", 0, 0], ["none", "start", 4, 0], ["end", "start", 8, 0],
            ["start", "none", 0, 2], ["end", "none", 8, 2],
            ["start", "end", 0, 4], ["none", "end", 4, 4], ["end", "end", 8, 4],
        ]);
        expect(resizeHandleAt(handles, {x: 7.5, y: 3.8}, HANDLE_REACH)?.center).toEqual({x: 8, y: 4});
        expect(resizeHandleAt(handles, {x: 2, y: 2}, HANDLE_REACH)).toBeUndefined();
    });
});
