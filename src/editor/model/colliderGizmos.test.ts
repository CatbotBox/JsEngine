import {describe, expect, test} from "../../engine/testing/harness";
import type {Entity} from "../../engine/core";
import type {EditorColliderShape} from "../editorProtocol";
import {CIRCLE_SEGMENTS, colliderWireframe, HALF_CIRCLE_SEGMENTS} from "./colliderGizmos";
import type {GizmoView, WorldSegment} from "./colliderGizmos";
import {dotVectors, subtractVectors, vectorLength} from "./editorCameraMath";
import type {Vector3} from "./editorCameraMath";
import {BOX_EDGES} from "./viewProjection";

const DIGITS = 5;
const ENTITY = 1 as Entity;
const NOT_TRIGGER = false;
const BOX_EDGE_COUNT = 12;
const GREAT_CIRCLES = 3;
const SAME_HEIGHT_UNITS = 1e-9;
const CAPSULE_SILHOUETTE_SEGMENTS = 2 + 2 * HALF_CIRCLE_SEGMENTS;
const CAPSULE_PERSPECTIVE_SEGMENTS = 2 * CAPSULE_SILHOUETTE_SEGMENTS + 2 * CIRCLE_SEGMENTS;

const ORTHOGRAPHIC: GizmoView = {projection: "orthographic", camera: {position: [0, 0, 0], rotation: [0, 0, 0, 1]}};
const PERSPECTIVE: GizmoView = {projection: "perspective", camera: {position: [0, 0, -10], rotation: [0, 0, 0, 1], fieldOfViewDegrees: 60}};

function pointsOf(segments: readonly WorldSegment[]): Vector3[] {
    return segments.flatMap(([from, to]) => [from, to]);
}

function distanceToSegment(point: Vector3, from: Vector3, to: Vector3): number {
    const along = subtractVectors(to, from);
    const lengthSquared = dotVectors(along, along);
    const t = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1, dotVectors(subtractVectors(point, from), along) / lengthSquared));
    return vectorLength(subtractVectors(point, [from[0] + along[0] * t, from[1] + along[1] * t, from[2] + along[2] * t]));
}

function sphere(center: Vector3, radius: number): EditorColliderShape {
    return {kind: "sphere", entity: ENTITY, trigger: NOT_TRIGGER, center, radius};
}

function capsule(center: Vector3, axis: Vector3, halfHeight: number, radius: number): EditorColliderShape {
    return {kind: "capsule", entity: ENTITY, trigger: NOT_TRIGGER, center, axis, halfHeight, radius};
}

function expectClosedLoop(segments: readonly WorldSegment[]): void {
    for (let index = 1; index < segments.length; index++) expect(segments[index][0]).toEqual(segments[index - 1][1]);
    expect(segments[segments.length - 1][1]).toEqual(segments[0][0]);
}

describe("collider wireframes", () => {
    test("a box is its twelve edges between the corners along its own axes", () => {
        const shape: EditorColliderShape = {
            kind: "box", entity: ENTITY, trigger: NOT_TRIGGER, center: [1, 2, 3],
            axes: [[0, 1, 0], [-1, 0, 0], [0, 0, 1]], halfExtents: [2, 1, 0.5],
        };
        const segments = colliderWireframe(shape, ORTHOGRAPHIC);
        expect(segments.length).toBe(BOX_EDGE_COUNT);
        const corners: Vector3[] = [[2, 0, 2.5], [2, 4, 2.5], [0, 0, 2.5], [0, 4, 2.5], [2, 0, 3.5], [2, 4, 3.5], [0, 0, 3.5], [0, 4, 3.5]];
        segments.forEach(([from, to], index) => {
            const [a, b] = BOX_EDGES[index];
            from.forEach((value, axis) => expect(value).toBeCloseTo(corners[a][axis], DIGITS));
            to.forEach((value, axis) => expect(value).toBeCloseTo(corners[b][axis], DIGITS));
        });
    });

    test("an orthographic sphere is one closed circle facing the view", () => {
        const center: Vector3 = [3, -2, 4];
        const segments = colliderWireframe(sphere(center, 2), ORTHOGRAPHIC);
        expect(segments.length).toBe(CIRCLE_SEGMENTS);
        expectClosedLoop(segments);
        for (const point of pointsOf(segments)) {
            expect(vectorLength(subtractVectors(point, center))).toBeCloseTo(2, DIGITS);
            expect(point[2]).toBeCloseTo(center[2], DIGITS);
        }
    });

    test("a perspective sphere is three great circles and the silhouette the camera sees, with no silhouette from inside", () => {
        const center: Vector3 = [1, 2, 0];
        const radius = 3;
        const segments = colliderWireframe(sphere(center, radius), PERSPECTIVE);
        expect(segments.length).toBe((GREAT_CIRCLES + 1) * CIRCLE_SEGMENTS);
        for (const point of pointsOf(segments)) expect(vectorLength(subtractVectors(point, center))).toBeCloseTo(radius, DIGITS);
        const silhouette = segments.slice(GREAT_CIRCLES * CIRCLE_SEGMENTS);
        expectClosedLoop(silhouette);
        const camera = PERSPECTIVE.camera.position;
        for (const point of pointsOf(silhouette)) {
            expect(dotVectors(subtractVectors(point, camera), subtractVectors(point, center))).toBeCloseTo(0, DIGITS);
        }
        const inside = colliderWireframe(sphere([0, 0, -9], radius), PERSPECTIVE);
        expect(inside.length).toBe(GREAT_CIRCLES * CIRCLE_SEGMENTS);
    });

    test("an orthographic capsule across the view is a stadium at its own depth", () => {
        const center: Vector3 = [2, 1, 5];
        const radius = 0.5;
        const segments = colliderWireframe(capsule(center, [1, 0, 0], 2, radius), ORTHOGRAPHIC);
        expect(segments.length).toBe(CAPSULE_SILHOUETTE_SEGMENTS);
        for (const point of pointsOf(segments)) {
            expect(distanceToSegment(point, [0, 1, 5], [4, 1, 5])).toBeCloseTo(radius, DIGITS);
            expect(point[2]).toBeCloseTo(center[2], DIGITS);
        }
    });

    test("an orthographic capsule along the view is one circle", () => {
        const center: Vector3 = [0, 0, 1];
        const segments = colliderWireframe(capsule(center, [0, 0, 1], 2, 1), ORTHOGRAPHIC);
        expect(segments.length).toBe(CIRCLE_SEGMENTS);
        expectClosedLoop(segments);
        for (const point of pointsOf(segments)) expect(vectorLength(subtractVectors(point, center))).toBeCloseTo(1, DIGITS);
    });

    test("a perspective capsule adds the second silhouette and a ring at each end, even with no height or along the view", () => {
        const center: Vector3 = [0, 0, 5];
        const radius = 1;
        const halfHeight = 2;
        const segments = colliderWireframe(capsule(center, [0, 1, 0], halfHeight, radius), PERSPECTIVE);
        expect(segments.length).toBe(CAPSULE_PERSPECTIVE_SEGMENTS);
        for (const point of pointsOf(segments)) expect(distanceToSegment(point, [0, -2, 5], [0, 2, 5])).toBeCloseTo(radius, DIGITS);
        for (const end of [halfHeight, -halfHeight]) {
            const ring = segments.filter(([from, to]) => Math.abs(from[1] - end) < SAME_HEIGHT_UNITS && Math.abs(to[1] - end) < SAME_HEIGHT_UNITS);
            expect(ring.length).toBe(CIRCLE_SEGMENTS);
        }
        expect(colliderWireframe(capsule(center, [0, 1, 0], 0, radius), PERSPECTIVE).length).toBe(CAPSULE_PERSPECTIVE_SEGMENTS);
        expect(colliderWireframe(capsule([0, 0, 5], [0, 0, 1], halfHeight, radius), PERSPECTIVE).length).toBe(CAPSULE_PERSPECTIVE_SEGMENTS);
    });
});
