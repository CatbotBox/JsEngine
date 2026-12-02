export const REFERENCE_A = 0, REFERENCE_B = 1;
const SIDE_PLANE_EDGE = 4;

const SPHERE_KIND = 0, FACE_KIND = 1, EDGE_KIND = 2;
const POSITIVE_BIT = 1, NEGATIVE_BIT = 0;

const AXIS_BITS = 2;
const FACE_SIGN_SHIFT = AXIS_BITS;
const FACE_CODE_BITS = AXIS_BITS + 1;
const EDGE_FIRST_SIGN_SHIFT = AXIS_BITS, EDGE_SECOND_SIGN_SHIFT = AXIS_BITS + 1;
const EDGE_CODE_BITS = AXIS_BITS + 2;

const CLIP_SOURCE_BITS = 3;
const CLIP_PLANE_SHIFT = CLIP_SOURCE_BITS;
const CLIP_CROSSING_SHIFT = CLIP_PLANE_SHIFT + AXIS_BITS;
const CLIP_FEATURE_BITS = CLIP_CROSSING_SHIFT + 1;
const CLIP_CROSSING = 1;

const INCIDENT_FACE_SHIFT = CLIP_FEATURE_BITS;
const REFERENCE_FACE_SHIFT = INCIDENT_FACE_SHIFT + FACE_CODE_BITS;
const REFERENCE_BOX_SHIFT = REFERENCE_FACE_SHIFT + FACE_CODE_BITS;
const EDGE_A_SHIFT = 0, EDGE_B_SHIFT = EDGE_CODE_BITS;
const KIND_SHIFT = REFERENCE_BOX_SHIFT + 1;

export const SPHERE_FEATURE = SPHERE_KIND << KIND_SHIFT;

function signBit(sign: number): number {
    return sign > 0 ? POSITIVE_BIT : NEGATIVE_BIT;
}

export function faceCode(axis: number, sign: number): number {
    return axis | signBit(sign) << FACE_SIGN_SHIFT;
}

export function edgeCode(axis: number, firstSign: number, secondSign: number): number {
    return axis | signBit(firstSign) << EDGE_FIRST_SIGN_SHIFT | signBit(secondSign) << EDGE_SECOND_SIGN_SHIFT;
}

export function incidentEdgeFrom(corner: number): number {
    return corner;
}

export function sidePlaneEdge(plane: number): number {
    return SIDE_PLANE_EDGE + plane;
}

export function vertexClipFeature(vertex: number): number {
    return vertex;
}

export function crossingClipFeature(edge: number, plane: number): number {
    return edge | plane << CLIP_PLANE_SHIFT | CLIP_CROSSING << CLIP_CROSSING_SHIFT;
}

export function faceFeature(referenceBox: number, referenceFace: number, incidentFace: number, clipFeature: number): number {
    return FACE_KIND << KIND_SHIFT | referenceBox << REFERENCE_BOX_SHIFT | referenceFace << REFERENCE_FACE_SHIFT
        | incidentFace << INCIDENT_FACE_SHIFT | clipFeature;
}

export function edgeFeature(edgeA: number, edgeB: number): number {
    return EDGE_KIND << KIND_SHIFT | edgeA << EDGE_A_SHIFT | edgeB << EDGE_B_SHIFT;
}
