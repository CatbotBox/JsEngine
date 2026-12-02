import type {EditorColliderShape, EditorViewInfo} from "../editorProtocol";
import {addVectors, AXIS_X, AXIS_Y, AXIS_Z, crossVectors, forwardOf, normalizeVector, scaleVector, subtractVectors, vectorLength} from "./editorCameraMath";
import type {Vector3} from "./editorCameraMath";
import {BOX_EDGES, viewAxisOf} from "./viewProjection";

export type WorldSegment = readonly [Vector3, Vector3];

export type GizmoView = Pick<EditorViewInfo, "projection" | "camera">;

export const CIRCLE_SEGMENTS = 48;
export const HALF_CIRCLE_SEGMENTS = CIRCLE_SEGMENTS / 2;

const DEGENERATE_LENGTH = 1e-9;
const MOSTLY_ALONG_X = 0.9;
const FULL_TURN_RADIANS = Math.PI * 2;
const HALF_TURN_RADIANS = Math.PI;
const BOX_CORNER_COUNT = 8;
const X_BIT = 1;
const Y_BIT = 2;
const Z_BIT = 4;

interface PlaneBasis {
    readonly u: Vector3;
    readonly w: Vector3;
}

function planeBasisOf(normal: Vector3): PlaneBasis {
    const helper = Math.abs(normal[0]) < MOSTLY_ALONG_X ? AXIS_X : AXIS_Y;
    const u = normalizeVector(crossVectors(normal, helper));
    return {u, w: crossVectors(normal, u)};
}

function arcPoints(center: Vector3, basis: PlaneBasis, radius: number, sweepRadians: number, segments: number): Vector3[] {
    const points: Vector3[] = [];
    for (let index = 0; index <= segments; index++) {
        const angle = sweepRadians * index / segments;
        points.push(addVectors(center, addVectors(scaleVector(basis.u, radius * Math.cos(angle)), scaleVector(basis.w, radius * Math.sin(angle)))));
    }
    return points;
}

function polyline(points: readonly Vector3[]): WorldSegment[] {
    const segments: WorldSegment[] = [];
    for (let index = 1; index < points.length; index++) segments.push([points[index - 1], points[index]]);
    return segments;
}

function circle(center: Vector3, basis: PlaneBasis, radius: number): WorldSegment[] {
    const points = arcPoints(center, basis, radius, FULL_TURN_RADIANS, CIRCLE_SEGMENTS);
    points[CIRCLE_SEGMENTS] = points[0];
    return polyline(points);
}

function halfCircle(center: Vector3, basis: PlaneBasis, radius: number): WorldSegment[] {
    return polyline(arcPoints(center, basis, radius, HALF_TURN_RADIANS, HALF_CIRCLE_SEGMENTS));
}

function viewDirectionOf(center: Vector3, view: GizmoView): Vector3 {
    if (view.projection !== "perspective") return viewAxisOf(view);
    const toCenter = subtractVectors(center, view.camera.position);
    return vectorLength(toCenter) > DEGENERATE_LENGTH ? normalizeVector(toCenter) : forwardOf(view.camera.rotation);
}

function boxWireframe(center: Vector3, axes: readonly [Vector3, Vector3, Vector3], halfExtents: Vector3): WorldSegment[] {
    const corners: Vector3[] = [];
    for (let index = 0; index < BOX_CORNER_COUNT; index++) {
        const alongX = scaleVector(axes[0], (index & X_BIT) === 0 ? -halfExtents[0] : halfExtents[0]);
        const alongY = scaleVector(axes[1], (index & Y_BIT) === 0 ? -halfExtents[1] : halfExtents[1]);
        const alongZ = scaleVector(axes[2], (index & Z_BIT) === 0 ? -halfExtents[2] : halfExtents[2]);
        corners.push(addVectors(center, addVectors(alongX, addVectors(alongY, alongZ))));
    }
    return BOX_EDGES.map(([a, b]) => [corners[a], corners[b]]);
}

function sphereWireframe(center: Vector3, radius: number, view: GizmoView): WorldSegment[] {
    if (view.projection !== "perspective") return circle(center, planeBasisOf(viewDirectionOf(center, view)), radius);
    const segments = [
        ...circle(center, {u: AXIS_X, w: AXIS_Y}, radius),
        ...circle(center, {u: AXIS_Y, w: AXIS_Z}, radius),
        ...circle(center, {u: AXIS_Z, w: AXIS_X}, radius),
    ];
    const toCenter = subtractVectors(center, view.camera.position);
    const distance = vectorLength(toCenter);
    if (distance <= radius) return segments;
    const normal = scaleVector(toCenter, 1 / distance);
    const silhouetteCenter = subtractVectors(center, scaleVector(normal, radius * radius / distance));
    const silhouetteRadius = radius * Math.sqrt(1 - radius * radius / (distance * distance));
    return [...segments, ...circle(silhouetteCenter, planeBasisOf(normal), silhouetteRadius)];
}

function capsuleWireframe(center: Vector3, axis: Vector3, halfHeight: number, radius: number, view: GizmoView): WorldSegment[] {
    const perspective = view.projection === "perspective";
    const across = crossVectors(axis, viewDirectionOf(center, view));
    const alongView = vectorLength(across) <= DEGENERATE_LENGTH;
    if (alongView && !perspective) return circle(center, planeBasisOf(axis), radius);
    const u = alongView ? planeBasisOf(axis).u : normalizeVector(across);
    const w = crossVectors(axis, u);
    const top = addVectors(center, scaleVector(axis, halfHeight));
    const bottom = subtractVectors(center, scaleVector(axis, halfHeight));
    const down = scaleVector(axis, -1);
    const sides = (side: Vector3): WorldSegment[] => [
        [addVectors(bottom, scaleVector(side, radius)), addVectors(top, scaleVector(side, radius))],
        [subtractVectors(bottom, scaleVector(side, radius)), subtractVectors(top, scaleVector(side, radius))],
    ];
    const caps = (side: Vector3): WorldSegment[] => [
        ...halfCircle(top, {u: side, w: axis}, radius),
        ...halfCircle(bottom, {u: side, w: down}, radius),
    ];
    const silhouette = [...sides(u), ...caps(u)];
    if (!perspective) return silhouette;
    const rings = {u, w};
    return [...silhouette, ...sides(w), ...caps(w), ...circle(top, rings, radius), ...circle(bottom, rings, radius)];
}

export function colliderWireframe(shape: EditorColliderShape, view: GizmoView): WorldSegment[] {
    switch (shape.kind) {
        case "box":
            return boxWireframe(shape.center, shape.axes, shape.halfExtents);
        case "sphere":
            return sphereWireframe(shape.center, shape.radius, view);
        case "capsule":
            return capsuleWireframe(shape.center, shape.axis, shape.halfHeight, shape.radius, view);
    }
}
