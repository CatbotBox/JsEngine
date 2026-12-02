import {AXIS_X, AXIS_Y, AXIS_Z, BOX_CENTRE_X, BOX_CENTRE_Y, BOX_CENTRE_Z} from "../shapes/box";
import {alongAxis, axisOffset, BOX_AXES, boxReachAlong, halfExtent, nextAxis, PLANAR_AXIS_LENGTH} from "./boxAxes";
import {ClipPolygon} from "./clipPolygon";
import {ContactCandidates, FLAT_Z} from "./contactCandidates";
import {edgeCode, edgeFeature, faceCode, faceFeature, incidentEdgeFrom, REFERENCE_A, REFERENCE_B, vertexClipFeature} from "./contactFeatures";
import {NO_MANIFOLD} from "./contactManifolds";
import type {ContactManifolds} from "./contactManifolds";
import {HALF} from "../../math/units";

const NO_AXIS = -1;
const PARALLEL_EDGE_SINE = 1e-6;
const SHALLOWER_EDGE_RATIO = 1.05;
const SHALLOWER_EDGE_MARGIN_UNITS = 5e-4;
const SHALLOWER_FACE_MARGIN_UNITS = 5e-4;
const POSITIVE = 1, NEGATIVE = -1;
const IGNORING_Z = true;
const CORNER_PP = 0, CORNER_NP = 1, CORNER_NN = 2, CORNER_PN = 3;
const INCIDENT_CORNERS = 4, SIDE_PLANES = 4;
const PLANE_ALONG_FIRST = 0, PLANE_AGAINST_FIRST = 1, PLANE_ALONG_SECOND = 2, PLANE_AGAINST_SECOND = 3;

class AxisSearch {
    public faceADepth = Infinity;
    public faceAAxis = NO_AXIS;
    public faceBDepth = Infinity;
    public faceBAxis = NO_AXIS;
    public edgeDepth = Infinity;
    public edgeAxisA = NO_AXIS;
    public edgeAxisB = NO_AXIS;

    public reset(): void {
        this.faceADepth = Infinity;
        this.faceAAxis = NO_AXIS;
        this.faceBDepth = Infinity;
        this.faceBAxis = NO_AXIS;
        this.edgeDepth = Infinity;
        this.edgeAxisA = NO_AXIS;
        this.edgeAxisB = NO_AXIS;
    }

    public offerFaceA(depth: number, axis: number): void {
        if (depth >= this.faceADepth) return;
        this.faceADepth = depth;
        this.faceAAxis = axis;
    }

    public offerFaceB(depth: number, axis: number): void {
        if (depth >= this.faceBDepth) return;
        this.faceBDepth = depth;
        this.faceBAxis = axis;
    }

    public offerEdge(depth: number, axisA: number, axisB: number): void {
        if (depth >= this.edgeDepth) return;
        this.edgeDepth = depth;
        this.edgeAxisA = axisA;
        this.edgeAxisB = axisB;
    }
}

let search: AxisSearch;
let rotation: Float64Array;
let centreAlongA: Float64Array, centreAlongB: Float64Array;
let axis: Float64Array;
let clipped: ClipPolygon, spare: ClipPolygon;
let candidates: ContactCandidates;
let scratchAllocated = false;

function allocateScratch(): void {
    const clippedVertexCapacity = INCIDENT_CORNERS << SIDE_PLANES;
    search = new AxisSearch();
    rotation = new Float64Array(BOX_AXES * BOX_AXES);
    centreAlongA = new Float64Array(BOX_AXES);
    centreAlongB = new Float64Array(BOX_AXES);
    axis = new Float64Array(BOX_AXES);
    clipped = new ClipPolygon(clippedVertexCapacity);
    spare = new ClipPolygon(clippedVertexCapacity);
    candidates = new ContactCandidates(clippedVertexCapacity);
    scratchAllocated = true;
}

function rotationAt(axisA: number, axisB: number): number {
    return rotation[axisA * BOX_AXES + axisB];
}

function clamped(value: number, half: number): number {
    return value < -half ? -half : value > half ? half : value;
}

function edgeClearlyShallower(edgeDepth: number, faceDepth: number): boolean {
    return edgeDepth * SHALLOWER_EDGE_RATIO + SHALLOWER_EDGE_MARGIN_UNITS < faceDepth;
}

function faceClearlyShallower(candidateDepth: number, currentDepth: number): boolean {
    return candidateDepth + SHALLOWER_FACE_MARGIN_UNITS < currentDepth;
}

function wroteFaceAxis(box: Float64Array, offset: number, k: number, ignoreZ: boolean): boolean {
    const start = axisOffset(offset, k);
    const x = box[start + AXIS_X], y = box[start + AXIS_Y];
    if (!ignoreZ) {
        axis[AXIS_X] = x;
        axis[AXIS_Y] = y;
        axis[AXIS_Z] = box[start + AXIS_Z];
        return true;
    }
    const length = Math.sqrt(x * x + y * y);
    if (length < PLANAR_AXIS_LENGTH) return false;
    axis[AXIS_X] = x / length;
    axis[AXIS_Y] = y / length;
    axis[AXIS_Z] = FLAT_Z;
    return true;
}

function wrotePlanarEdgeAxis(a: Float64Array, oa: number, i: number, b: Float64Array, ob: number, j: number): boolean {
    const ua = axisOffset(oa, i), ub = axisOffset(ob, j);
    const ax = a[ua + AXIS_X], ay = a[ua + AXIS_Y], az = a[ua + AXIS_Z];
    const bx = b[ub + AXIS_X], by = b[ub + AXIS_Y], bz = b[ub + AXIS_Z];
    const cx = ay * bz - az * by, cy = az * bx - ax * bz, cz = ax * by - ay * bx;
    const spaceLength = Math.sqrt(cx * cx + cy * cy + cz * cz);
    if (spaceLength < PARALLEL_EDGE_SINE) return false;
    const planarLength = Math.sqrt(cx * cx + cy * cy);
    if (planarLength < PLANAR_AXIS_LENGTH * spaceLength) return false;
    axis[AXIS_X] = cx / planarLength;
    axis[AXIS_Y] = cy / planarLength;
    axis[AXIS_Z] = FLAT_Z;
    return true;
}

function writeSpaceEdgeAxis(a: Float64Array, oa: number, i: number, j: number): void {
    const i1 = nextAxis(i), i2 = nextAxis(i1);
    const along1 = -rotationAt(i2, j), along2 = rotationAt(i1, j);
    const length = Math.sqrt(along1 * along1 + along2 * along2);
    const u1 = axisOffset(oa, i1), u2 = axisOffset(oa, i2);
    axis[AXIS_X] = (a[u1 + AXIS_X] * along1 + a[u2 + AXIS_X] * along2) / length;
    axis[AXIS_Y] = (a[u1 + AXIS_Y] * along1 + a[u2 + AXIS_Y] * along2) / length;
    axis[AXIS_Z] = (a[u1 + AXIS_Z] * along1 + a[u2 + AXIS_Z] * along2) / length;
}

function fillRotationAndCentreOffsets(a: Float64Array, oa: number, b: Float64Array, ob: number): void {
    const tx = b[ob + BOX_CENTRE_X] - a[oa + BOX_CENTRE_X];
    const ty = b[ob + BOX_CENTRE_Y] - a[oa + BOX_CENTRE_Y];
    const tz = b[ob + BOX_CENTRE_Z] - a[oa + BOX_CENTRE_Z];
    for (let i = 0; i < BOX_AXES; i++) {
        const ua = axisOffset(oa, i);
        centreAlongA[i] = alongAxis(a, ua, tx, ty, tz);
        centreAlongB[i] = alongAxis(b, axisOffset(ob, i), tx, ty, tz);
        for (let j = 0; j < BOX_AXES; j++) {
            const ub = axisOffset(ob, j);
            rotation[i * BOX_AXES + j] = alongAxis(a, ua, b[ub + AXIS_X], b[ub + AXIS_Y], b[ub + AXIS_Z]);
        }
    }
}

function separatedAlongSpaceAxes(a: Float64Array, oa: number, b: Float64Array, ob: number): boolean {
    fillRotationAndCentreOffsets(a, oa, b, ob);
    search.reset();
    const ha0 = halfExtent(a, oa, 0), ha1 = halfExtent(a, oa, 1), ha2 = halfExtent(a, oa, 2);
    const hb0 = halfExtent(b, ob, 0), hb1 = halfExtent(b, ob, 1), hb2 = halfExtent(b, ob, 2);
    for (let i = 0; i < BOX_AXES; i++) {
        const reachB = hb0 * Math.abs(rotationAt(i, 0)) + hb1 * Math.abs(rotationAt(i, 1)) + hb2 * Math.abs(rotationAt(i, 2));
        const depth = halfExtent(a, oa, i) + reachB - Math.abs(centreAlongA[i]);
        if (depth < 0) return true;
        search.offerFaceA(depth, i);
    }
    for (let j = 0; j < BOX_AXES; j++) {
        const reachA = ha0 * Math.abs(rotationAt(0, j)) + ha1 * Math.abs(rotationAt(1, j)) + ha2 * Math.abs(rotationAt(2, j));
        const depth = halfExtent(b, ob, j) + reachA - Math.abs(centreAlongB[j]);
        if (depth < 0) return true;
        search.offerFaceB(depth, j);
    }
    for (let i = 0; i < BOX_AXES; i++) {
        const i1 = nextAxis(i), i2 = nextAxis(i1);
        for (let j = 0; j < BOX_AXES; j++) {
            const j1 = nextAxis(j), j2 = nextAxis(j1);
            const r1 = rotationAt(i1, j), r2 = rotationAt(i2, j);
            const length = Math.sqrt(r1 * r1 + r2 * r2);
            if (length < PARALLEL_EDGE_SINE) continue;
            const reach = halfExtent(a, oa, i1) * Math.abs(r2) + halfExtent(a, oa, i2) * Math.abs(r1)
                + halfExtent(b, ob, j1) * Math.abs(rotationAt(i, j2)) + halfExtent(b, ob, j2) * Math.abs(rotationAt(i, j1));
            const gap = Math.abs(centreAlongA[i2] * r1 - centreAlongA[i1] * r2);
            const depth = (reach - gap) / length;
            if (depth < 0) return true;
            search.offerEdge(depth, i, j);
        }
    }
    return false;
}

function planarDepth(a: Float64Array, oa: number, b: Float64Array, ob: number, tx: number, ty: number): number {
    const nx = axis[AXIS_X], ny = axis[AXIS_Y];
    return boxReachAlong(a, oa, nx, ny, FLAT_Z) + boxReachAlong(b, ob, nx, ny, FLAT_Z) - Math.abs(tx * nx + ty * ny);
}

function separatedAlongPlaneAxes(a: Float64Array, oa: number, b: Float64Array, ob: number): boolean {
    const tx = b[ob + BOX_CENTRE_X] - a[oa + BOX_CENTRE_X], ty = b[ob + BOX_CENTRE_Y] - a[oa + BOX_CENTRE_Y];
    search.reset();
    for (let i = 0; i < BOX_AXES; i++) {
        if (!wroteFaceAxis(a, oa, i, IGNORING_Z)) continue;
        const depth = planarDepth(a, oa, b, ob, tx, ty);
        if (depth < 0) return true;
        search.offerFaceA(depth, i);
    }
    for (let j = 0; j < BOX_AXES; j++) {
        if (!wroteFaceAxis(b, ob, j, IGNORING_Z)) continue;
        const depth = planarDepth(a, oa, b, ob, tx, ty);
        if (depth < 0) return true;
        search.offerFaceB(depth, j);
    }
    for (let i = 0; i < BOX_AXES; i++) {
        for (let j = 0; j < BOX_AXES; j++) {
            if (!wrotePlanarEdgeAxis(a, oa, i, b, ob, j)) continue;
            const depth = planarDepth(a, oa, b, ob, tx, ty);
            if (depth < 0) return true;
            search.offerEdge(depth, i, j);
        }
    }
    return false;
}

function writeIncidentFace(box: Float64Array, offset: number, k: number, sign: number): void {
    const k1 = nextAxis(k), k2 = nextAxis(k1);
    const uk = axisOffset(offset, k), u1 = axisOffset(offset, k1), u2 = axisOffset(offset, k2);
    const hk = halfExtent(box, offset, k) * sign, h1 = halfExtent(box, offset, k1), h2 = halfExtent(box, offset, k2);
    const fx = box[offset + BOX_CENTRE_X] + box[uk + AXIS_X] * hk;
    const fy = box[offset + BOX_CENTRE_Y] + box[uk + AXIS_Y] * hk;
    const fz = box[offset + BOX_CENTRE_Z] + box[uk + AXIS_Z] * hk;
    const e1x = box[u1 + AXIS_X] * h1, e1y = box[u1 + AXIS_Y] * h1, e1z = box[u1 + AXIS_Z] * h1;
    const e2x = box[u2 + AXIS_X] * h2, e2y = box[u2 + AXIS_Y] * h2, e2z = box[u2 + AXIS_Z] * h2;
    clipped.clear();
    clipped.add(fx + e1x + e2x, fy + e1y + e2y, fz + e1z + e2z, vertexClipFeature(CORNER_PP), incidentEdgeFrom(CORNER_PP));
    clipped.add(fx - e1x + e2x, fy - e1y + e2y, fz - e1z + e2z, vertexClipFeature(CORNER_NP), incidentEdgeFrom(CORNER_NP));
    clipped.add(fx - e1x - e2x, fy - e1y - e2y, fz - e1z - e2z, vertexClipFeature(CORNER_NN), incidentEdgeFrom(CORNER_NN));
    clipped.add(fx + e1x - e2x, fy + e1y - e2y, fz + e1z - e2z, vertexClipFeature(CORNER_PN), incidentEdgeFrom(CORNER_PN));
}

function clipToSlab(box: Float64Array, offset: number, sideAxis: number, alongPlane: number, againstPlane: number): void {
    const start = axisOffset(offset, sideAxis);
    const nx = box[start + AXIS_X], ny = box[start + AXIS_Y], nz = box[start + AXIS_Z];
    const centre = alongAxis(box, start, box[offset + BOX_CENTRE_X], box[offset + BOX_CENTRE_Y], box[offset + BOX_CENTRE_Z]);
    const half = halfExtent(box, offset, sideAxis);
    clipped.clipInto(spare, nx, ny, nz, centre + half, alongPlane);
    spare.clipInto(clipped, -nx, -ny, -nz, half - centre, againstPlane);
}

function mostAntiParallelAxis(box: Float64Array, offset: number, nx: number, ny: number, nz: number): number {
    let best = 0, bestAlong = Math.abs(alongAxis(box, axisOffset(offset, 0), nx, ny, nz));
    for (let k = 1; k < BOX_AXES; k++) {
        const along = Math.abs(alongAxis(box, axisOffset(offset, k), nx, ny, nz));
        if (along > bestAlong) {
            bestAlong = along;
            best = k;
        }
    }
    return best;
}

function collideFaceInto(out: ContactManifolds, ref: Float64Array, oRef: number, refAxis: number, inc: Float64Array, oInc: number,
                         referenceBox: number, ignoreZ: boolean): number {
    wroteFaceAxis(ref, oRef, refAxis, ignoreZ);
    const tx = inc[oInc + BOX_CENTRE_X] - ref[oRef + BOX_CENTRE_X];
    const ty = inc[oInc + BOX_CENTRE_Y] - ref[oRef + BOX_CENTRE_Y];
    const tz = inc[oInc + BOX_CENTRE_Z] - ref[oRef + BOX_CENTRE_Z];
    const refSign = tx * axis[AXIS_X] + ty * axis[AXIS_Y] + tz * axis[AXIS_Z] < 0 ? NEGATIVE : POSITIVE;
    const nx = axis[AXIS_X] * refSign, ny = axis[AXIS_Y] * refSign, nz = axis[AXIS_Z] * refSign;
    const reach = ignoreZ ? boxReachAlong(ref, oRef, nx, ny, nz) : halfExtent(ref, oRef, refAxis);
    const refOffset = ref[oRef + BOX_CENTRE_X] * nx + ref[oRef + BOX_CENTRE_Y] * ny + ref[oRef + BOX_CENTRE_Z] * nz + reach;
    const incAxis = mostAntiParallelAxis(inc, oInc, nx, ny, nz);
    const incSign = alongAxis(inc, axisOffset(oInc, incAxis), nx, ny, nz) > 0 ? NEGATIVE : POSITIVE;
    writeIncidentFace(inc, oInc, incAxis, incSign);
    const side1 = nextAxis(refAxis), side2 = nextAxis(side1);
    clipToSlab(ref, oRef, side1, PLANE_ALONG_FIRST, PLANE_AGAINST_FIRST);
    clipToSlab(ref, oRef, side2, PLANE_ALONG_SECOND, PLANE_AGAINST_SECOND);
    const referenceFace = faceCode(refAxis, refSign), incidentFace = faceCode(incAxis, incSign);
    candidates.clear();
    for (let k = 0; k < clipped.count; k++) {
        const px = clipped.x[k], py = clipped.y[k], pz = clipped.z[k];
        const depth = refOffset - (px * nx + py * ny + pz * nz);
        if (depth < 0) continue;
        const toMidpoint = depth * HALF;
        candidates.add(px + nx * toMidpoint, py + ny * toMidpoint, ignoreZ ? FLAT_Z : pz + nz * toMidpoint, depth,
            faceFeature(referenceBox, referenceFace, incidentFace, clipped.vertexFeature[k]));
    }
    candidates.mergeCoincident();
    const sign = referenceBox === REFERENCE_A ? POSITIVE : NEGATIVE;
    return candidates.writeInto(out, nx * sign, ny * sign, ignoreZ ? FLAT_Z : nz * sign);
}

function supportSign(box: Float64Array, offset: number, k: number, nx: number, ny: number, nz: number): number {
    return alongAxis(box, axisOffset(offset, k), nx, ny, nz) < 0 ? NEGATIVE : POSITIVE;
}

function collideEdgesInto(out: ContactManifolds, a: Float64Array, oa: number, b: Float64Array, ob: number, ignoreZ: boolean): number {
    const i = search.edgeAxisA, j = search.edgeAxisB;
    if (ignoreZ) wrotePlanarEdgeAxis(a, oa, i, b, ob, j);
    else writeSpaceEdgeAxis(a, oa, i, j);
    const ax = a[oa + BOX_CENTRE_X], ay = a[oa + BOX_CENTRE_Y], az = a[oa + BOX_CENTRE_Z];
    const bx = b[ob + BOX_CENTRE_X], by = b[ob + BOX_CENTRE_Y], bz = b[ob + BOX_CENTRE_Z];
    const orientation = (bx - ax) * axis[AXIS_X] + (by - ay) * axis[AXIS_Y] + (bz - az) * axis[AXIS_Z] < 0 ? NEGATIVE : POSITIVE;
    const nx = axis[AXIS_X] * orientation, ny = axis[AXIS_Y] * orientation, nz = axis[AXIS_Z] * orientation;
    const i1 = nextAxis(i), i2 = nextAxis(i1), j1 = nextAxis(j), j2 = nextAxis(j1);
    const signA1 = supportSign(a, oa, i1, nx, ny, nz), signA2 = supportSign(a, oa, i2, nx, ny, nz);
    const signB1 = -supportSign(b, ob, j1, nx, ny, nz), signB2 = -supportSign(b, ob, j2, nx, ny, nz);
    const ua = axisOffset(oa, i), ua1 = axisOffset(oa, i1), ua2 = axisOffset(oa, i2);
    const ub = axisOffset(ob, j), ub1 = axisOffset(ob, j1), ub2 = axisOffset(ob, j2);
    const ha1 = halfExtent(a, oa, i1) * signA1, ha2 = halfExtent(a, oa, i2) * signA2;
    const hb1 = halfExtent(b, ob, j1) * signB1, hb2 = halfExtent(b, ob, j2) * signB2;
    const pax = ax + a[ua1 + AXIS_X] * ha1 + a[ua2 + AXIS_X] * ha2;
    const pay = ay + a[ua1 + AXIS_Y] * ha1 + a[ua2 + AXIS_Y] * ha2;
    const paz = az + a[ua1 + AXIS_Z] * ha1 + a[ua2 + AXIS_Z] * ha2;
    const pbx = bx + b[ub1 + AXIS_X] * hb1 + b[ub2 + AXIS_X] * hb2;
    const pby = by + b[ub1 + AXIS_Y] * hb1 + b[ub2 + AXIS_Y] * hb2;
    const pbz = bz + b[ub1 + AXIS_Z] * hb1 + b[ub2 + AXIS_Z] * hb2;
    const dax = a[ua + AXIS_X], day = a[ua + AXIS_Y], daz = a[ua + AXIS_Z];
    const dbx = b[ub + AXIS_X], dby = b[ub + AXIS_Y], dbz = b[ub + AXIS_Z];
    const cx = day * dbz - daz * dby, cy = daz * dbx - dax * dbz, cz = dax * dby - day * dbx;
    const denominator = cx * cx + cy * cy + cz * cz;
    const rx = pax - pbx, ry = pay - pby, rz = paz - pbz;
    const cosine = dax * dbx + day * dby + daz * dbz;
    const alongA = dax * rx + day * ry + daz * rz, alongB = dbx * rx + dby * ry + dbz * rz;
    const halfA = halfExtent(a, oa, i), halfB = halfExtent(b, ob, j);
    let s = denominator > 0 ? clamped((cosine * alongB - alongA) / denominator, halfA) : 0;
    let t = cosine * s + alongB;
    if (t < -halfB || t > halfB) {
        t = clamped(t, halfB);
        s = clamped(t * cosine - alongA, halfA);
    }
    const x = (pax + dax * s + pbx + dbx * t) * HALF;
    const y = (pay + day * s + pby + dby * t) * HALF;
    const z = ignoreZ ? FLAT_Z : (paz + daz * s + pbz + dbz * t) * HALF;
    const manifold = out.openManifold(nx, ny, ignoreZ ? FLAT_Z : nz);
    out.addPoint(x, y, z, search.edgeDepth, edgeFeature(edgeCode(i, signA1, signA2), edgeCode(j, signB1, signB2)));
    return manifold;
}

export function collideBoxesInto(out: ContactManifolds, a: Float64Array, oa: number, b: Float64Array, ob: number, ignoreZ: boolean): number {
    if (!scratchAllocated) allocateScratch();
    const separated = ignoreZ ? separatedAlongPlaneAxes(a, oa, b, ob) : separatedAlongSpaceAxes(a, oa, b, ob);
    if (separated) return NO_MANIFOLD;
    const hasFace = search.faceAAxis !== NO_AXIS || search.faceBAxis !== NO_AXIS, hasEdge = search.edgeAxisA !== NO_AXIS;
    if (!hasFace) return hasEdge ? collideEdgesInto(out, a, oa, b, ob, ignoreZ) : NO_MANIFOLD;
    if (hasEdge && edgeClearlyShallower(search.edgeDepth, Math.min(search.faceADepth, search.faceBDepth))) return collideEdgesInto(out, a, oa, b, ob, ignoreZ);
    const manifold = faceClearlyShallower(search.faceBDepth, search.faceADepth)
        ? collideFaceInto(out, b, ob, search.faceBAxis, a, oa, REFERENCE_B, ignoreZ)
        : collideFaceInto(out, a, oa, search.faceAAxis, b, ob, REFERENCE_A, ignoreZ);
    if (manifold !== NO_MANIFOLD || !hasEdge) return manifold;
    return collideEdgesInto(out, a, oa, b, ob, ignoreZ);
}
