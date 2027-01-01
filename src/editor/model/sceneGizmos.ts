import type {Entity} from "../../engine/core";
import type {EditorViewInfo} from "../editorProtocol";
import type {Quaternion, Vector3} from "./editorCameraMath";
import type {EditorTool} from "./editorTools";
import type {HandleModes} from "./handleModes";
import {selectedBoundsOf} from "./sceneSelectionShapes";
import {handleAxes, handleAxisRotation, handleOrigin, WORLD_AXES} from "./transformMath";
import {distanceToSegmentPx, isInFront, overlayPointOf, overlayRectOf, projectedBoundsRect, projectPoint, rectContains, screenAxisPx} from "./viewProjection";
import type {OverlayScale, ScreenPoint, ScreenSegment} from "./viewProjection";

export interface SceneGizmoMetrics {
    readonly handleLength: number;
    readonly hitDistance: number;
    readonly endSize: number;
    readonly ringRadius: number;
    readonly clickSlop: number;
}

export type SceneGizmoHandle =
    | {readonly kind: "moveAxis", readonly axisIndex: number, readonly axis: Vector3, readonly screenPerUnit: ScreenPoint, readonly segment: ScreenSegment}
    | {readonly kind: "scaleAxis", readonly axisIndex: number, readonly direction: ScreenPoint, readonly segment: ScreenSegment}
    | {readonly kind: "scaleCenter", readonly center: ScreenPoint}
    | {readonly kind: "ring", readonly center: ScreenPoint, readonly radius: number}
    | {readonly kind: "free"};

export interface SceneGizmoState {
    readonly tool: EditorTool;
    readonly selection: readonly Entity[];
    readonly primary: Entity | undefined;
    readonly handleModes: HandleModes;
}

const AXES_IN_2D = 2;
const ALONG_ENTITY = true;

export function gizmoOrigin(info: EditorViewInfo, state: SceneGizmoState): Vector3 | undefined {
    return handleOrigin(selectedBoundsOf(info, state.selection), state.primary, state.handleModes.position);
}

export function selectionRotationOf(info: EditorViewInfo, state: SceneGizmoState): Quaternion {
    return handleAxisRotation(selectedBoundsOf(info, state.selection), state.primary, ALONG_ENTITY);
}

function gizmoAxes(info: EditorViewInfo, state: SceneGizmoState): Vector3[] {
    const alongEntity = state.tool === "scale" || state.handleModes.rotation === "local";
    const rotation = handleAxisRotation(selectedBoundsOf(info, state.selection), state.primary, alongEntity);
    return handleAxes(rotation, info.projection === "perspective" ? WORLD_AXES.length : AXES_IN_2D);
}

export function buildGizmoHandles(info: EditorViewInfo, scale: OverlayScale, state: SceneGizmoState, metrics: SceneGizmoMetrics): SceneGizmoHandle[] {
    const origin = gizmoOrigin(info, state);
    if (state.tool === "hand" || state.tool === "paint" || origin === undefined) return [];
    const projected = projectPoint(info.worldToScreen, origin);
    if (!isInFront(projected)) return [];
    const center = overlayPointOf(scale, projected);
    if (state.tool === "rotate") return [{kind: "ring", center, radius: metrics.ringRadius}];
    const handles: SceneGizmoHandle[] = [];
    for (const [axisIndex, axis] of gizmoAxes(info, state).entries()) {
        const perUnit = screenAxisPx(info.worldToScreen, scale, origin, axis);
        if (perUnit === undefined) continue;
        const length = Math.hypot(perUnit.x, perUnit.y);
        if (length === 0) continue;
        const direction = {x: perUnit.x / length, y: perUnit.y / length};
        const segment = {from: center, to: {x: center.x + direction.x * metrics.handleLength, y: center.y + direction.y * metrics.handleLength}};
        if (state.tool === "move") handles.push({kind: "moveAxis", axisIndex, axis, screenPerUnit: perUnit, segment});
        else handles.push({kind: "scaleAxis", axisIndex, direction, segment});
    }
    if (state.tool === "scale") handles.push({kind: "scaleCenter", center});
    return handles;
}

function gapTo(handle: SceneGizmoHandle, point: ScreenPoint, metrics: SceneGizmoMetrics): number | undefined {
    switch (handle.kind) {
        case "ring":
            return Math.abs(Math.hypot(point.x - handle.center.x, point.y - handle.center.y) - handle.radius);
        case "scaleCenter":
            return Math.hypot(point.x - handle.center.x, point.y - handle.center.y) - metrics.endSize;
        case "free":
            return undefined;
        default:
            return distanceToSegmentPx(point, handle.segment);
    }
}

export function gizmoHandleAt(handles: readonly SceneGizmoHandle[], point: ScreenPoint, metrics: SceneGizmoMetrics): SceneGizmoHandle | undefined {
    let best: {readonly handle: SceneGizmoHandle, readonly gap: number} | undefined;
    for (const handle of handles) {
        const gap = gapTo(handle, point, metrics);
        if (gap !== undefined && gap <= metrics.hitDistance && (best === undefined || gap < best.gap)) best = {handle, gap};
    }
    return best?.handle;
}

export function sameGizmoHandle(a: SceneGizmoHandle, b: SceneGizmoHandle): boolean {
    if ((a.kind === "moveAxis" && b.kind === "moveAxis") || (a.kind === "scaleAxis" && b.kind === "scaleAxis")) return a.axisIndex === b.axisIndex;
    return a.kind === b.kind;
}

export function isOverSelection(point: ScreenPoint, info: EditorViewInfo, scale: OverlayScale, selection: readonly Entity[], metrics: SceneGizmoMetrics): boolean {
    return selectedBoundsOf(info, selection).some(bounds => {
        const rect = projectedBoundsRect(info.worldToScreen, bounds.min, bounds.max);
        return rect !== undefined && rectContains(overlayRectOf(scale, rect), point, metrics.hitDistance);
    });
}
