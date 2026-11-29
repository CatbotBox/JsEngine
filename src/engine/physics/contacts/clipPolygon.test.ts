import {describe, expect, test} from "../../testing/harness";
import {ClipPolygon} from "./clipPolygon";
import {crossingClipFeature, incidentEdgeFrom, sidePlaneEdge, vertexClipFeature} from "./contactFeatures";

const CAPACITY = 16;
const PLANE_X = 1, PLANE_Y = 0, PLANE_Z = 0;
const FIRST_PLANE = 0, SECOND_PLANE = 1;
const CORNERS: readonly (readonly [number, number])[] = [[1, 1], [-1, 1], [-1, -1], [1, -1]];

function square(): ClipPolygon {
    const polygon = new ClipPolygon(CAPACITY);
    CORNERS.forEach(([x, z], corner) => polygon.add(x, 0, z, vertexClipFeature(corner), incidentEdgeFrom(corner)));
    return polygon;
}

function vertices(polygon: ClipPolygon): number[][] {
    return Array.from({length: polygon.count}, (_, k) => [polygon.x[k], polygon.z[k], polygon.vertexFeature[k]]);
}

describe("ClipPolygon", () => {
    test("cutting a square in half names the cut points by edge and plane", () => {
        const from = square(), to = new ClipPolygon(CAPACITY);
        from.clipInto(to, PLANE_X, PLANE_Y, PLANE_Z, 0, FIRST_PLANE);
        expect(vertices(to)).toEqual([
            [0, 1, crossingClipFeature(incidentEdgeFrom(0), FIRST_PLANE)],
            [-1, 1, vertexClipFeature(1)],
            [-1, -1, vertexClipFeature(2)],
            [0, -1, crossingClipFeature(incidentEdgeFrom(2), FIRST_PLANE)],
        ]);
        expect(to.edgeFeature[3]).toBe(sidePlaneEdge(FIRST_PLANE));
    });

    test("a corner of two planes is named by both planes", () => {
        const from = square(), middle = new ClipPolygon(CAPACITY), to = new ClipPolygon(CAPACITY);
        from.clipInto(middle, PLANE_X, PLANE_Y, PLANE_Z, 0, FIRST_PLANE);
        middle.clipInto(to, 0, 0, 1, 0, SECOND_PLANE);
        const features = vertices(to).map(vertex => vertex[2]);
        expect(features.includes(crossingClipFeature(sidePlaneEdge(FIRST_PLANE), SECOND_PLANE))).toBe(true);
        expect(new Set(features).size).toBe(features.length);
    });

    test("vertices on the plane stay once and the polygon outside vanishes", () => {
        const from = square(), to = new ClipPolygon(CAPACITY);
        from.clipInto(to, PLANE_X, PLANE_Y, PLANE_Z, 1, FIRST_PLANE);
        expect(to.count).toBe(CORNERS.length);
        from.clipInto(to, PLANE_X, PLANE_Y, PLANE_Z, -2, FIRST_PLANE);
        expect(to.count).toBe(0);
    });
});
