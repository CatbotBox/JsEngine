import type {SceneJsonValue} from "../../engine/scene";
import type {EditorViewInfo} from "../editorProtocol";
import {addVectors, degreesToRadians, dotVectors, scaleVector} from "./editorCameraMath";
import type {Quaternion, Vector3} from "./editorCameraMath";
import type {SceneGizmoHandle} from "./sceneGizmos";
import {LOCAL_POSITION, LOCAL_ROTATION, LOCAL_SCALE, QUATERNION_KEY, VEC3_KEY} from "./sceneTransformTargets";
import type {TransformTarget} from "./sceneTransformTargets";
import type {SnapSteps} from "./snapSteps";
import {localDeltaOf, rotatedAboutWorldAxis, snappedDeltaFrom, snappedMoveDelta, snapToIncrement} from "./transformMath";
import {HOLDS_NO_ENTITIES} from "./undoStack";
import type {FieldChange} from "./undoStack";
import {amountAlongScreenAxis, pointerAngleRadians, viewAxisOf, viewPlaneDelta, viewRotationSign, wrapAngleRadians} from "./viewProjection";
import type {OverlayScale, ScreenPoint} from "./viewProjection";

export const MIN_SCALE_FACTOR = 0.01;

export interface TransformDragState {
    readonly handle: SceneGizmoHandle;
    readonly start: ScreenPoint;
    readonly current: ScreenPoint;
    readonly origin: ScreenPoint;
    readonly worldOrigin: Vector3;
    readonly startTwist: number | undefined;
    readonly depth: number;
    readonly info: EditorViewInfo;
    readonly scale: OverlayScale;
    readonly snapping: boolean;
    readonly handleLength: number;
}

const UNSCALED = 1;

export function transformLabelOf(handle: SceneGizmoHandle): string {
    if (handle.kind === "ring") return "Rotate";
    if (handle.kind === "scaleAxis" || handle.kind === "scaleCenter") return "Scale";
    return "Move";
}

function fieldChange(target: TransformTarget, typeName: string, key: string, before: SceneJsonValue, after: Vector3 | Quaternion): FieldChange {
    return {entity: target.entity, typeName, key, before, after: [...after], entityShape: HOLDS_NO_ENTITIES};
}

function moveChanges(drag: TransformDragState, targets: readonly TransformTarget[], steps: SnapSteps, pointerDelta: ScreenPoint): FieldChange[] {
    const {handle, info, scale} = drag;
    const snap = info.projection === "perspective" ? steps.move3d : steps.move2d;
    let worldDelta: Vector3;
    if (handle.kind === "moveAxis") {
        let amount = amountAlongScreenAxis(handle.screenPerUnit, pointerDelta);
        if (drag.snapping) amount = snappedDeltaFrom(dotVectors(drag.worldOrigin, handle.axis), amount, snap);
        worldDelta = scaleVector(handle.axis, amount);
    } else {
        worldDelta = viewPlaneDelta(info, drag.depth, pointerDelta.x / scale.pxPerUnitX, pointerDelta.y / scale.pxPerUnitY);
        if (drag.snapping) worldDelta = snappedMoveDelta(drag.worldOrigin, worldDelta, snap);
    }
    const changes: FieldChange[] = [];
    for (const target of targets) {
        if (target.position === undefined || target.positionJson === undefined) continue;
        changes.push(fieldChange(target, LOCAL_POSITION, VEC3_KEY, target.positionJson, addVectors(target.position, localDeltaOf(target.parentLinear, worldDelta))));
    }
    return changes;
}

function rotateChanges(drag: TransformDragState, targets: readonly TransformTarget[], steps: SnapSteps): FieldChange[] {
    const angle = wrapAngleRadians(pointerAngleRadians(drag.origin, drag.current) - pointerAngleRadians(drag.origin, drag.start));
    const axis = viewAxisOf(drag.info);
    const step = degreesToRadians(steps.rotateDegrees);
    let radians = viewRotationSign(drag.info) * angle;
    if (drag.snapping) radians = drag.startTwist === undefined ? snapToIncrement(radians, step) : snappedDeltaFrom(drag.startTwist, radians, step);
    return targets.map(target => fieldChange(target, LOCAL_ROTATION, QUATERNION_KEY, target.rotationJson, rotatedAboutWorldAxis(target.rotation, target.parentRotation, axis, radians)));
}

function scaleChanges(drag: TransformDragState, targets: readonly TransformTarget[], steps: SnapSteps, pointerDelta: ScreenPoint): FieldChange[] {
    const handle = drag.handle;
    const along = handle.kind === "scaleAxis" ? pointerDelta.x * handle.direction.x + pointerDelta.y * handle.direction.y : pointerDelta.x - pointerDelta.y;
    const factor = Math.max(MIN_SCALE_FACTOR, UNSCALED + along / drag.handleLength);
    return targets.map(target => {
        const scaled = target.scale.map((component, index) => {
            if (handle.kind === "scaleAxis" && index !== handle.axisIndex) return component;
            const value = component * factor;
            return drag.snapping ? snapToIncrement(value, steps.scale) : value;
        });
        return fieldChange(target, LOCAL_SCALE, VEC3_KEY, target.scaleJson, [scaled[0], scaled[1], scaled[2]]);
    });
}

export function transformChanges(drag: TransformDragState, targets: readonly TransformTarget[], steps: SnapSteps): FieldChange[] {
    const pointerDelta = {x: drag.current.x - drag.start.x, y: drag.current.y - drag.start.y};
    switch (drag.handle.kind) {
        case "ring":
            return rotateChanges(drag, targets, steps);
        case "scaleAxis":
        case "scaleCenter":
            return scaleChanges(drag, targets, steps, pointerDelta);
        default:
            return moveChanges(drag, targets, steps, pointerDelta);
    }
}
