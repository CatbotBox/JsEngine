import {describe, expect, test} from "../../testing/harness";
import {crossingClipFeature, edgeCode, edgeFeature, faceCode, faceFeature, incidentEdgeFrom, REFERENCE_A, REFERENCE_B, sidePlaneEdge, SPHERE_FEATURE, vertexClipFeature} from "./contactFeatures";

const AXES = [0, 1, 2];
const SIGNS = [-1, 1];
const CORNERS = [0, 1, 2, 3];
const PLANES = [0, 1, 2, 3];

function clipFeatures(): number[] {
    const edges = [...CORNERS.map(incidentEdgeFrom), ...PLANES.map(sidePlaneEdge)];
    return [...CORNERS.map(vertexClipFeature), ...edges.flatMap(edge => PLANES.map(plane => crossingClipFeature(edge, plane)))];
}

function faceCodes(): number[] {
    return AXES.flatMap(axis => SIGNS.map(sign => faceCode(axis, sign)));
}

function edgeCodes(): number[] {
    return AXES.flatMap(axis => SIGNS.flatMap(first => SIGNS.map(second => edgeCode(axis, first, second))));
}

describe("contact features", () => {
    test("every face, edge and sphere feature encodes to its own id", () => {
        const faces = [REFERENCE_A, REFERENCE_B].flatMap(box => faceCodes().flatMap(reference => faceCodes().flatMap(incident =>
            clipFeatures().map(clip => faceFeature(box, reference, incident, clip)))));
        const edges = edgeCodes().flatMap(a => edgeCodes().map(b => edgeFeature(a, b)));
        const all = [...faces, ...edges, SPHERE_FEATURE];
        expect(new Set(all).size).toBe(all.length);
        expect(all.every(id => id >= 0)).toBe(true);
    });
});
