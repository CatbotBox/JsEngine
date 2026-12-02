import {describe, expect, test} from "../../engine/testing/harness";
import type {Entity} from "../../engine/core";
import {FakeSceneWorld} from "./fakeSceneWorld";
import type {SceneGizmoHandle} from "./sceneGizmos";
import {MIN_SCALE_FACTOR, transformChanges, transformLabelOf} from "./sceneTransformChanges";
import type {TransformDragState} from "./sceneTransformChanges";
import type {TransformTarget} from "./sceneTransformTargets";
import {DEFAULT_SNAP_STEPS} from "./snapSteps";
import {IDENTITY_MATRIX3} from "./transformMath";
import {SCREEN_UNIT_GIZMO_METRICS} from "./sceneViewArea";

const ENTITY = 1 as Entity;
const CENTER = {x: 10, y: 10};
const SNAPPING = true;
const FREE = false;
const DIGITS = 6;
const QUARTER_TURN_HALF_SINE = Math.SQRT1_2;
const TARGET: TransformTarget = {
    entity: ENTITY, position: [1, 2, 0], positionJson: [1, 2, 0], rotation: [0, 0, 0, 1], rotationJson: [0, 0, 0, 1],
    scale: [1, 1, 1], scaleJson: [1, 1, 1], parentLinear: IDENTITY_MATRIX3, parentRotation: [0, 0, 0, 1],
};
const MOVE_X: SceneGizmoHandle = {kind: "moveAxis", axisIndex: 0, axis: [1, 0, 0], screenPerUnit: {x: 1, y: 0}, segment: {from: CENTER, to: {x: 19, y: 10}}};
const SCALE_X: SceneGizmoHandle = {kind: "scaleAxis", axisIndex: 0, direction: {x: 1, y: 0}, segment: {from: CENTER, to: {x: 19, y: 10}}};

function drag(handle: SceneGizmoHandle, start: {x: number, y: number}, current: {x: number, y: number}, snapping: boolean): TransformDragState {
    return {
        handle, start, current, origin: CENTER, worldOrigin: [0, 0, 0], startTwist: 0, depth: 1, info: new FakeSceneWorld().viewInfo(),
        scale: {originLeftPx: 0, originTopPx: 0, pxPerUnitX: 1, pxPerUnitY: 2}, snapping, handleLength: SCREEN_UNIT_GIZMO_METRICS.handleLength,
    };
}

function after(state: TransformDragState): readonly number[] {
    return transformChanges(state, [TARGET], DEFAULT_SNAP_STEPS)[0].after as readonly number[];
}

describe("gizmo drags become transform field changes", () => {
    test("a move arrow moves along its axis by the pointer's travel along it, snapping to the 2D move step when asked", () => {
        expect(after(drag(MOVE_X, {x: 15, y: 10}, {x: 18.5, y: 11}, FREE))).toEqual([1 + 3.5, 2, 0]);
        expect(after(drag(MOVE_X, {x: 15, y: 10}, {x: 18.4, y: 11}, SNAPPING))).toEqual([1 + 3, 2, 0]);
        const [change] = transformChanges(drag(MOVE_X, {x: 15, y: 10}, {x: 16, y: 10}, FREE), [TARGET], DEFAULT_SNAP_STEPS);
        expect([change.typeName, change.key, change.before, transformLabelOf(MOVE_X)]).toEqual(["LocalPosition", "xyz", [1, 2, 0], "Move"]);
    });

    test("a free drag moves in the view plane, a row of the overlay being half a screen row", () => {
        expect(after(drag({kind: "free"}, {x: 10, y: 10}, {x: 13, y: 14}, FREE))).toEqual([1 + 3, 2 + 2 * 2, 0]);
    });

    test("the ring turns about the view axis by the pointer's angle around the centre, snapped to the rotate step", () => {
        const ring: SceneGizmoHandle = {kind: "ring", center: CENTER, radius: 8};
        const quarter = after(drag(ring, {x: 18, y: 10}, {x: 10, y: 18}, FREE));
        expect(quarter.map(value => Number(value.toFixed(DIGITS)))).toEqual([0, 0, Number(QUARTER_TURN_HALF_SINE.toFixed(DIGITS)), Number(QUARTER_TURN_HALF_SINE.toFixed(DIGITS))]);
        const snapped = after(drag(ring, {x: 18, y: 10}, {x: 18, y: 10.5}, SNAPPING));
        expect(snapped.map(value => Number(value.toFixed(DIGITS)))).toEqual([0, 0, 0, 1]);
        expect(transformLabelOf(ring)).toBe("Rotate");
    });

    test("a scale handle scales its axis by the drag over the handle length, never below the minimum factor", () => {
        expect(after(drag(SCALE_X, {x: 19, y: 10}, {x: 23.5, y: 10}, FREE))).toEqual([1.5, 1, 1]);
        expect(after(drag(SCALE_X, {x: 19, y: 10}, {x: -100, y: 10}, FREE))).toEqual([MIN_SCALE_FACTOR, 1, 1]);
        expect(after(drag({kind: "scaleCenter", center: CENTER}, {x: 10, y: 10}, {x: 14.5, y: 10}, SNAPPING))).toEqual([1.5, 1.5, 1.5]);
    });
});
