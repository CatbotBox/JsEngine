import {describe, expect, test} from "../../engine/testing/harness";
import type {Entity} from "../../engine/core";
import {FakeSceneWorld} from "./fakeSceneWorld";
import {DEFAULT_HANDLE_MODES} from "./handleModes";
import type {EditorTool} from "./editorTools";
import {buildGizmoHandles, gizmoHandleAt, isOverSelection} from "./sceneGizmos";
import type {SceneGizmoState} from "./sceneGizmos";
import {SCREEN_UNIT_GIZMO_METRICS, sceneOverlayPointOf, sceneOverlayScaleOf, uiUnitsOfOverlay} from "./sceneViewArea";
import type {OverlayScale} from "./viewProjection";

const ISO_SCALE: OverlayScale = {originLeftPx: 0, originTopPx: 0, pxPerUnitX: 1, pxPerUnitY: 2};
const METRICS = SCREEN_UNIT_GIZMO_METRICS;
const CENTER = {x: 10, y: 10};
const SELECTED = true;
const NOTHING_SELECTED = false;

function fixture(tool: EditorTool, selected: boolean = SELECTED) {
    const world = new FakeSceneWorld();
    const entity = world.addInspected("box", [{typeName: "LocalPosition", fields: {xyz: [0, 0, 0]}}]);
    const selection: readonly Entity[] = selected ? [entity] : [];
    const state: SceneGizmoState = {tool, selection, primary: selection[0], handleModes: DEFAULT_HANDLE_MODES};
    const info = world.viewInfo([entity]);
    return {info, state, handles: buildGizmoHandles(info, ISO_SCALE, state, METRICS)};
}

describe("scene gizmo handles", () => {
    test("the move tool in 2D shows an X and a Y arrow from the selection's centre, the length of a handle on screen", () => {
        const {handles} = fixture("move");
        expect(handles.map(handle => handle.kind === "moveAxis" ? [handle.axisIndex, handle.segment.from, handle.segment.to] : handle.kind)).toEqual([
            [0, CENTER, {x: CENTER.x + METRICS.handleLength, y: CENTER.y}],
            [1, CENTER, {x: CENTER.x, y: CENTER.y - METRICS.handleLength}],
        ]);
    });

    test("hit tests pick the nearest handle within the hit distance, the scale centre before its axes, the rotate ring along its rim", () => {
        const move = fixture("move").handles;
        expect(gizmoHandleAt(move, {x: 15, y: 10.5}, METRICS)).toBe(move[0]);
        expect(gizmoHandleAt(move, {x: 10.5, y: 4}, METRICS)).toBe(move[1]);
        expect(gizmoHandleAt(move, {x: 15, y: 12}, METRICS)).toBeUndefined();
        const scale = fixture("scale").handles;
        expect(gizmoHandleAt(scale, CENTER, METRICS)?.kind).toBe("scaleCenter");
        expect(gizmoHandleAt(scale, {x: 18, y: 10}, METRICS)?.kind).toBe("scaleAxis");
        const ring = fixture("rotate").handles;
        expect(ring).toEqual([{kind: "ring", center: CENTER, radius: METRICS.ringRadius}]);
        expect(gizmoHandleAt(ring, {x: CENTER.x, y: CENTER.y + METRICS.ringRadius + 0.5}, METRICS)?.kind).toBe("ring");
        expect(gizmoHandleAt(ring, CENTER, METRICS)).toBeUndefined();
    });

    test("the hand tool and an empty selection show no handles; a point selection is hit near its marker", () => {
        expect(fixture("hand").handles).toEqual([]);
        expect(fixture("move", NOTHING_SELECTED).handles).toEqual([]);
        const {info, state} = fixture("move");
        expect(isOverSelection({x: 10.5, y: 10.5}, info, ISO_SCALE, state.selection, METRICS)).toBe(true);
        expect(isOverSelection({x: 14, y: 10}, info, ISO_SCALE, state.selection, METRICS)).toBe(false);
    });
});

describe("scene view areas in the editor app", () => {
    test("map the view's screen units to an overlay where a row counts twice, and back to UI units", () => {
        const area = {left: 4, top: 3, width: 20, height: 10, visible: {left: 4, top: 3, right: 24, bottom: 13}, covered: [], columns: 40, rows: 20};
        expect(sceneOverlayScaleOf(area)).toEqual({originLeftPx: 0, originTopPx: 0, pxPerUnitX: 0.5, pxPerUnitY: 1});
        expect(sceneOverlayPointOf(area, 9, 5)).toEqual({x: 5, y: 4});
        expect(uiUnitsOfOverlay({x: 5, y: 4}, 2)).toEqual({x: 2.5, y: 1});
        expect(sceneOverlayScaleOf({...area, columns: 0})).toBeUndefined();
    });
});
