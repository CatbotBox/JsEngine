import {AXIS_X, AXIS_Y, AXIS_Z, BOX_CENTRE_X, BOX_CENTRE_Y, BOX_CENTRE_Z, BOX_STRIDE} from "../shapes/box";
import {CAPSULE_AXIS, CAPSULE_HALF, SHAPE_CAPSULE} from "../shapes/capsule";
import {SegmentInBox} from "../shapes/segmentInBox";
import {closestParameterToPoint, OTHER_PARAMETER, OWN_PARAMETER, PARAMETER_PAIR, writeClosestCapsuleParameters} from "../shapes/segments";
import {SHAPE_SPHERE} from "../shapeRecords";
import type {ShapeRecords} from "../shapeRecords";
import {axisOffset, BOX_AXES, boxReachAlong, nextAxis, PLANAR_AXIS_LENGTH} from "./boxAxes";
import {faceCode} from "./contactFeatures";
import {NO_MANIFOLD} from "./contactManifolds";
import type {ContactManifolds} from "./contactManifolds";
import {HALF} from "../../math/units";

const CAPSULE_AS_A = -1, CAPSULE_AS_B = 1;
const FLAT_Z = 0;
const UNIT = 1, NONE = 0;
const POSITIVE = 1, NEGATIVE = -1;
const NO_AXIS = -1;
const SEGMENT_NORMAL_AXIS = BOX_AXES;
const PLANAR_EDGE_CANDIDATES = 1;
const FACE_REGION_AXES = 1;
const SIDE_SLABS = 2, PLANES_PER_SLAB = 2;
const LOW_PLANE = 0, HIGH_PLANE = 1;
const COINCIDENT_UNITS = 1e-6;
const DIRECTIONLESS_UNITS = 1e-9;
const PARALLEL_EDGE_SINE = 1e-6;
const PARALLEL_AXES_SINE = 0.05;
const FLAT_FACE_MAX_Z = 1e-6;
const SHALLOWER_EDGE_RATIO = 1.05;
const SHALLOWER_EDGE_MARGIN_UNITS = 5e-4;
const UNBOUNDED_DEPTH = Infinity;

const KIND_BITS = 2;
const CLOSEST_KIND = 0, FACE_KIND = 1, EDGE_KIND = 2, PARALLEL_KIND = 3;
const SOURCE_BITS = 3, BOUND_BITS = 1;
const LOW_END = 0, HIGH_END = 1, FIRST_CLIP_SOURCE = 2;
const LOWER_BOUND = 0, UPPER_BOUND = 1;
const OWN_END = 0, OTHER_LOW_END = 1, OTHER_HIGH_END = 2;
const CLOSEST_FEATURE = CLOSEST_KIND;

const END_X = 0, END_Y = 1, END_Z = 2, END_DEPTH = 3, END_FLOATS = 4;
const BOUNDED_ENDS = 2;
const CAPSULES_IN_PAIR = 2, OWN_SIDE = 0;

let inBox: SegmentInBox;
let parameters: Float64Array;
let normal: Float64Array;
let ends: Float64Array;
let scratchAllocated = false;

function allocateScratch(): void {
    inBox = new SegmentInBox();
    parameters = new Float64Array(PARAMETER_PAIR);
    normal = new Float64Array(BOX_AXES);
    ends = new Float64Array(BOUNDED_ENDS * END_FLOATS);
    scratchAllocated = true;
}

function clamped(value: number, half: number): number {
    return value < -half ? -half : value > half ? half : value;
}

function clipSource(slab: number, plane: number): number {
    return FIRST_CLIP_SOURCE + slab * PLANES_PER_SLAB + plane;
}

function faceFeature(axis: number, sign: number, source: number): number {
    return FACE_KIND | (faceCode(axis, sign) << SOURCE_BITS | source) << KIND_BITS;
}

function edgeFeature(axis: number): number {
    return EDGE_KIND | axis << KIND_BITS;
}

function parallelFeature(bound: number, source: number): number {
    return PARALLEL_KIND | (source << BOUND_BITS | bound) << KIND_BITS;
}

function endStart(bound: number): number {
    return bound * END_FLOATS;
}

function edgeClearlyShallower(edgeDepth: number, faceDepth: number): boolean {
    return edgeDepth * SHALLOWER_EDGE_RATIO + SHALLOWER_EDGE_MARGIN_UNITS < faceDepth;
}

function writeNormal(x: number, y: number, z: number): void {
    const length = Math.sqrt(x * x + y * y + z * z);
    if (length === 0) {
        normal[AXIS_X] = NONE;
        normal[AXIS_Y] = UNIT;
        normal[AXIS_Z] = NONE;
        return;
    }
    normal[AXIS_X] = x / length;
    normal[AXIS_Y] = y / length;
    normal[AXIS_Z] = z / length;
}

function writePerpendicular(ax: number, ay: number, az: number, ignoreZ: boolean): void {
    if (ignoreZ) {
        writeNormal(-ay, ax, FLAT_Z);
        return;
    }
    const absX = Math.abs(ax), absY = Math.abs(ay), absZ = Math.abs(az);
    const ex = absX <= absY && absX <= absZ ? UNIT : NONE;
    const ey = ex === NONE && absY <= absZ ? UNIT : NONE;
    const ez = ex === NONE && ey === NONE ? UNIT : NONE;
    const along = ex * ax + ey * ay + ez * az;
    writeNormal(ex - along * ax, ey - along * ay, ez - along * az);
}

function writePerpendicularToward(ax: number, ay: number, az: number, tx: number, ty: number, tz: number, ignoreZ: boolean): void {
    const along = tx * ax + ty * ay + tz * az;
    const x = tx - along * ax, y = ty - along * ay, z = tz - along * az;
    if (ignoreZ || x * x + y * y + z * z <= DIRECTIONLESS_UNITS * DIRECTIONLESS_UNITS) writePerpendicular(ax, ay, az, ignoreZ);
    else writeNormal(x, y, z);
}

function collideCapsuleSphereInto(out: ContactManifolds, capsules: ShapeRecords, capsule: number, spheres: ShapeRecords, sphere: number,
                                  order: number, ignoreZ: boolean): number {
    const c = capsules.boxes, oc = capsule * BOX_STRIDE, axis = oc + CAPSULE_AXIS, radius = capsules.radius[capsule];
    const centres = spheres.boxes, os = sphere * BOX_STRIDE, sphereRadius = spheres.radius[sphere], reach = radius + sphereRadius;
    const sx = centres[os + BOX_CENTRE_X], sy = centres[os + BOX_CENTRE_Y], sz = centres[os + BOX_CENTRE_Z];
    const s = closestParameterToPoint(c, oc, sx, sy, sz);
    const qx = c[oc + BOX_CENTRE_X] + c[axis + AXIS_X] * s, qy = c[oc + BOX_CENTRE_Y] + c[axis + AXIS_Y] * s, qz = c[oc + BOX_CENTRE_Z] + c[axis + AXIS_Z] * s;
    const dx = qx - sx, dy = qy - sy, dz = ignoreZ ? FLAT_Z : qz - sz;
    const distanceSquared = dx * dx + dy * dy + dz * dz;
    if (distanceSquared > reach * reach) return NO_MANIFOLD;
    const distance = Math.sqrt(distanceSquared);
    if (distance <= DIRECTIONLESS_UNITS) writePerpendicular(c[axis + AXIS_X], c[axis + AXIS_Y], c[axis + AXIS_Z], ignoreZ);
    else writeNormal(dx, dy, dz);
    const nx = normal[AXIS_X], ny = normal[AXIS_Y], nz = normal[AXIS_Z], shift = (sphereRadius - radius) * HALF;
    const manifold = out.openManifold(nx * order, ny * order, ignoreZ ? FLAT_Z : nz * order);
    out.addPoint((qx + sx) * HALF + nx * shift, (qy + sy) * HALF + ny * shift, ignoreZ ? FLAT_Z : (qz + sz) * HALF + nz * shift,
        reach - distance, CLOSEST_FEATURE);
    return manifold;
}

function writeBoundedEnd(a: Float64Array, oa: number, b: Float64Array, ob: number, s: number, reach: number, shift: number,
                         ignoreZ: boolean, start: number): void {
    const ua = oa + CAPSULE_AXIS, ub = ob + CAPSULE_AXIS;
    const px = a[oa + BOX_CENTRE_X] + a[ua + AXIS_X] * s, py = a[oa + BOX_CENTRE_Y] + a[ua + AXIS_Y] * s, pz = a[oa + BOX_CENTRE_Z] + a[ua + AXIS_Z] * s;
    const t = closestParameterToPoint(b, ob, px, py, pz);
    const qx = b[ob + BOX_CENTRE_X] + b[ub + AXIS_X] * t, qy = b[ob + BOX_CENTRE_Y] + b[ub + AXIS_Y] * t, qz = b[ob + BOX_CENTRE_Z] + b[ub + AXIS_Z] * t;
    const dx = px - qx, dy = py - qy, dz = ignoreZ ? FLAT_Z : pz - qz;
    ends[start + END_X] = (px + qx) * HALF + normal[AXIS_X] * shift;
    ends[start + END_Y] = (py + qy) * HALF + normal[AXIS_Y] * shift;
    ends[start + END_Z] = ignoreZ ? FLAT_Z : (pz + qz) * HALF + normal[AXIS_Z] * shift;
    ends[start + END_DEPTH] = reach - Math.sqrt(dx * dx + dy * dy + dz * dz);
}

function addBoundedEnd(out: ContactManifolds, start: number, feature: number): void {
    out.addPoint(ends[start + END_X], ends[start + END_Y], ends[start + END_Z], ends[start + END_DEPTH], feature);
}

function collideParallelCapsulesInto(out: ContactManifolds, a: Float64Array, oa: number, ownRadius: number, b: Float64Array, ob: number, otherRadius: number,
                                     order: number, ignoreZ: boolean): number {
    const ua = oa + CAPSULE_AXIS, ub = ob + CAPSULE_AXIS, ownHalf = a[oa + CAPSULE_HALF], otherHalf = b[ob + CAPSULE_HALF];
    const ux = a[ua + AXIS_X], uy = a[ua + AXIS_Y], uz = a[ua + AXIS_Z];
    const centreAlong = (b[ob + BOX_CENTRE_X] - a[oa + BOX_CENTRE_X]) * ux + (b[ob + BOX_CENTRE_Y] - a[oa + BOX_CENTRE_Y]) * uy
        + (b[ob + BOX_CENTRE_Z] - a[oa + BOX_CENTRE_Z]) * uz;
    const spread = (b[ub + AXIS_X] * ux + b[ub + AXIS_Y] * uy + b[ub + AXIS_Z] * uz) * otherHalf;
    const lowEndAlong = centreAlong - spread, highEndAlong = centreAlong + spread;
    const lowFirst = lowEndAlong <= highEndAlong;
    const nearer = lowFirst ? lowEndAlong : highEndAlong, farther = lowFirst ? highEndAlong : lowEndAlong;
    let from = -ownHalf, fromSource = OWN_END, to = ownHalf, toSource = OWN_END;
    if (nearer > from) {
        from = nearer;
        fromSource = lowFirst ? OTHER_LOW_END : OTHER_HIGH_END;
    }
    if (farther < to) {
        to = farther;
        toSource = lowFirst ? OTHER_HIGH_END : OTHER_LOW_END;
    }
    if (to - from <= COINCIDENT_UNITS) return NO_MANIFOLD;
    const reach = ownRadius + otherRadius, shift = (otherRadius - ownRadius) * HALF;
    const lower = endStart(LOWER_BOUND), upper = endStart(UPPER_BOUND);
    writeBoundedEnd(a, oa, b, ob, from, reach, shift, ignoreZ, lower);
    writeBoundedEnd(a, oa, b, ob, to, reach, shift, ignoreZ, upper);
    if (ends[lower + END_DEPTH] < 0 || ends[upper + END_DEPTH] < 0) return NO_MANIFOLD;
    const manifold = out.openManifold(normal[AXIS_X] * order, normal[AXIS_Y] * order, ignoreZ ? FLAT_Z : normal[AXIS_Z] * order);
    addBoundedEnd(out, lower, parallelFeature(LOWER_BOUND, fromSource));
    addBoundedEnd(out, upper, parallelFeature(UPPER_BOUND, toSource));
    return manifold;
}

function crossingDepth(reach: number, ownReach: number, otherReach: number, tx: number, ty: number, tz: number, a: Float64Array, ua: number, b: Float64Array, ub: number): number {
    const nx = normal[AXIS_X], ny = normal[AXIS_Y], nz = normal[AXIS_Z];
    return reach + ownReach * Math.abs(a[ua + AXIS_X] * nx + a[ua + AXIS_Y] * ny + a[ua + AXIS_Z] * nz)
        + otherReach * Math.abs(b[ub + AXIS_X] * nx + b[ub + AXIS_Y] * ny + b[ub + AXIS_Z] * nz) - Math.abs(tx * nx + ty * ny + tz * nz);
}

function collideCrossingCapsulesInto(out: ContactManifolds, a: Float64Array, oa: number, ownRadius: number, b: Float64Array, ob: number, otherRadius: number,
                                     s: number, order: number, ignoreZ: boolean): number {
    const ua = oa + CAPSULE_AXIS, ub = ob + CAPSULE_AXIS, ownHalf = a[oa + CAPSULE_HALF], otherHalf = b[ob + CAPSULE_HALF], reach = ownRadius + otherRadius;
    const ux = a[ua + AXIS_X], uy = a[ua + AXIS_Y], uz = a[ua + AXIS_Z], vx = b[ub + AXIS_X], vy = b[ub + AXIS_Y], vz = b[ub + AXIS_Z];
    const tx = a[oa + BOX_CENTRE_X] - b[ob + BOX_CENTRE_X], ty = a[oa + BOX_CENTRE_Y] - b[ob + BOX_CENTRE_Y];
    const tz = ignoreZ ? FLAT_Z : a[oa + BOX_CENTRE_Z] - b[ob + BOX_CENTRE_Z];
    let bestX = NONE, bestY = UNIT, bestZ = NONE, bestDepth = Infinity;
    const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
    const crossLength = Math.sqrt(cx * cx + cy * cy + cz * cz);
    if (!ignoreZ && crossLength >= PARALLEL_EDGE_SINE) {
        writeNormal(cx, cy, cz);
        bestDepth = crossingDepth(reach, ownHalf, otherHalf, tx, ty, tz, a, ua, b, ub);
        bestX = normal[AXIS_X];
        bestY = normal[AXIS_Y];
        bestZ = normal[AXIS_Z];
    }
    for (let side = 0; side < CAPSULES_IN_PAIR; side++) {
        const own = side === OWN_SIDE;
        writePerpendicularToward(own ? ux : vx, own ? uy : vy, own ? uz : vz, tx, ty, tz, ignoreZ);
        const depth = crossingDepth(reach, ownHalf, otherHalf, tx, ty, tz, a, ua, b, ub);
        if (depth >= bestDepth) continue;
        bestDepth = depth;
        bestX = normal[AXIS_X];
        bestY = normal[AXIS_Y];
        bestZ = normal[AXIS_Z];
    }
    const sign = tx * bestX + ty * bestY + tz * bestZ < 0 ? NEGATIVE : POSITIVE;
    const nx = bestX * sign, ny = bestY * sign, nz = bestZ * sign, shift = (otherRadius - ownRadius) * HALF;
    const px = a[oa + BOX_CENTRE_X] + ux * s, py = a[oa + BOX_CENTRE_Y] + uy * s, pz = a[oa + BOX_CENTRE_Z] + uz * s;
    const manifold = out.openManifold(nx * order, ny * order, ignoreZ ? FLAT_Z : nz * order);
    out.addPoint(px + nx * shift, py + ny * shift, ignoreZ ? FLAT_Z : pz + nz * shift, bestDepth, CLOSEST_FEATURE);
    return manifold;
}

function collideCapsulesInto(out: ContactManifolds, own: ShapeRecords, ownIndex: number, others: ShapeRecords, otherIndex: number,
                             order: number, ignoreZ: boolean): number {
    const a = own.boxes, oa = ownIndex * BOX_STRIDE, b = others.boxes, ob = otherIndex * BOX_STRIDE, ua = oa + CAPSULE_AXIS, ub = ob + CAPSULE_AXIS;
    const ownRadius = own.radius[ownIndex], otherRadius = others.radius[otherIndex], reach = ownRadius + otherRadius;
    writeClosestCapsuleParameters(a, oa, b, ob, parameters);
    const s = parameters[OWN_PARAMETER], t = parameters[OTHER_PARAMETER];
    const ux = a[ua + AXIS_X], uy = a[ua + AXIS_Y], uz = a[ua + AXIS_Z], vx = b[ub + AXIS_X], vy = b[ub + AXIS_Y], vz = b[ub + AXIS_Z];
    const px = a[oa + BOX_CENTRE_X] + ux * s, py = a[oa + BOX_CENTRE_Y] + uy * s, pz = a[oa + BOX_CENTRE_Z] + uz * s;
    const qx = b[ob + BOX_CENTRE_X] + vx * t, qy = b[ob + BOX_CENTRE_Y] + vy * t, qz = b[ob + BOX_CENTRE_Z] + vz * t;
    const dx = px - qx, dy = py - qy, dz = ignoreZ ? FLAT_Z : pz - qz;
    const distanceSquared = dx * dx + dy * dy + dz * dz;
    if (distanceSquared > reach * reach) return NO_MANIFOLD;
    if (distanceSquared <= DIRECTIONLESS_UNITS * DIRECTIONLESS_UNITS) return collideCrossingCapsulesInto(out, a, oa, ownRadius, b, ob, otherRadius, s, order, ignoreZ);
    const distance = Math.sqrt(distanceSquared);
    writeNormal(dx, dy, dz);
    const cosine = ux * vx + uy * vy + uz * vz;
    if (1 - cosine * cosine <= PARALLEL_AXES_SINE * PARALLEL_AXES_SINE) {
        const manifold = collideParallelCapsulesInto(out, a, oa, ownRadius, b, ob, otherRadius, order, ignoreZ);
        if (manifold !== NO_MANIFOLD) return manifold;
    }
    const nx = normal[AXIS_X], ny = normal[AXIS_Y], nz = normal[AXIS_Z], shift = (otherRadius - ownRadius) * HALF;
    const manifold = out.openManifold(nx * order, ny * order, ignoreZ ? FLAT_Z : nz * order);
    out.addPoint((px + qx) * HALF + nx * shift, (py + qy) * HALF + ny * shift, ignoreZ ? FLAT_Z : (pz + qz) * HALF + nz * shift,
        reach - distance, CLOSEST_FEATURE);
    return manifold;
}

function faceIsFlat(box: Float64Array, offset: number, axis: number, ignoreZ: boolean): boolean {
    return !ignoreZ || Math.abs(box[axisOffset(offset, axis) + AXIS_Z]) <= FLAT_FACE_MAX_Z;
}

function wroteFaceNormal(box: Float64Array, offset: number, axis: number, ignoreZ: boolean): boolean {
    const start = axisOffset(offset, axis);
    const x = box[start + AXIS_X], y = box[start + AXIS_Y];
    if (!ignoreZ) {
        normal[AXIS_X] = x;
        normal[AXIS_Y] = y;
        normal[AXIS_Z] = box[start + AXIS_Z];
        return true;
    }
    if (Math.sqrt(x * x + y * y) < PLANAR_AXIS_LENGTH) return false;
    writeNormal(x, y, FLAT_Z);
    return true;
}

function wroteEdgeNormal(box: Float64Array, offset: number, axis: number, wx: number, wy: number, wz: number, ignoreZ: boolean): boolean {
    if (ignoreZ) {
        writeNormal(-wy, wx, FLAT_Z);
        return true;
    }
    const start = axisOffset(offset, axis), bx = box[start + AXIS_X], by = box[start + AXIS_Y], bz = box[start + AXIS_Z];
    const cx = wy * bz - wz * by, cy = wz * bx - wx * bz, cz = wx * by - wy * bx;
    if (Math.sqrt(cx * cx + cy * cy + cz * cz) < PARALLEL_EDGE_SINE) return false;
    writeNormal(cx, cy, cz);
    return true;
}

function addSegmentPoint(out: ContactManifolds, c: Float64Array, oc: number, s: number, depth: number, radius: number, nx: number, ny: number, nz: number,
                         feature: number, ignoreZ: boolean): void {
    const axis = oc + CAPSULE_AXIS, toSurface = depth * HALF - radius;
    out.addPoint(c[oc + BOX_CENTRE_X] + c[axis + AXIS_X] * s + nx * toSurface, c[oc + BOX_CENTRE_Y] + c[axis + AXIS_Y] * s + ny * toSurface,
        ignoreZ ? FLAT_Z : c[oc + BOX_CENTRE_Z] + c[axis + AXIS_Z] * s + nz * toSurface, depth, feature);
}

function collideAlongFaceInto(out: ContactManifolds, c: Float64Array, oc: number, radius: number, half: number, box: Float64Array, offset: number,
                              faceAxis: number, sign: number, maxDepth: number, order: number, ignoreZ: boolean): number {
    let from = -half, fromSource = LOW_END, to = half, toSource = HIGH_END;
    for (let slab = 0, side = nextAxis(faceAxis); slab < SIDE_SLABS; slab++, side = nextAxis(side)) {
        const direction = inBox.directions[side], start = inBox.offsets[side], limit = inBox.halves[side];
        if (direction === 0) {
            if (start < -limit || start > limit) return NO_MANIFOLD;
            continue;
        }
        const atLow = (-limit - start) / direction, atHigh = (limit - start) / direction, rising = direction > 0;
        const enter = rising ? atLow : atHigh, exit = rising ? atHigh : atLow;
        if (enter > from) {
            from = enter;
            fromSource = clipSource(slab, rising ? LOW_PLANE : HIGH_PLANE);
        }
        if (exit < to) {
            to = exit;
            toSource = clipSource(slab, rising ? HIGH_PLANE : LOW_PLANE);
        }
    }
    if (from > to) return NO_MANIFOLD;
    const faceHalf = inBox.halves[faceAxis];
    const depthFrom = radius + faceHalf - sign * inBox.coordinate(faceAxis, from), depthTo = radius + faceHalf - sign * inBox.coordinate(faceAxis, to);
    const keepFrom = depthFrom >= 0 && depthFrom <= maxDepth, keepTo = depthTo >= 0 && depthTo <= maxDepth && to - from > COINCIDENT_UNITS;
    if (!keepFrom && !keepTo) return NO_MANIFOLD;
    wroteFaceNormal(box, offset, faceAxis, ignoreZ);
    const nx = normal[AXIS_X] * sign, ny = normal[AXIS_Y] * sign, nz = normal[AXIS_Z] * sign;
    const manifold = out.openManifold(nx * order, ny * order, ignoreZ ? FLAT_Z : nz * order);
    if (keepFrom) addSegmentPoint(out, c, oc, from, depthFrom, radius, nx, ny, nz, faceFeature(faceAxis, sign, fromSource), ignoreZ);
    if (keepTo) addSegmentPoint(out, c, oc, to, depthTo, radius, nx, ny, nz, faceFeature(faceAxis, sign, toSource), ignoreZ);
    return manifold;
}

function collideSegmentInBoxInto(out: ContactManifolds, c: Float64Array, oc: number, radius: number, half: number, box: Float64Array, offset: number,
                                 s: number, order: number, ignoreZ: boolean): number {
    const axis = oc + CAPSULE_AXIS, wx = c[axis + AXIS_X], wy = c[axis + AXIS_Y], wz = c[axis + AXIS_Z];
    const tx = c[oc + BOX_CENTRE_X] - box[offset + BOX_CENTRE_X], ty = c[oc + BOX_CENTRE_Y] - box[offset + BOX_CENTRE_Y];
    const tz = ignoreZ ? FLAT_Z : c[oc + BOX_CENTRE_Z] - box[offset + BOX_CENTRE_Z];
    let faceAxis = NO_AXIS, faceDepth = Infinity, faceX = NONE, faceY = NONE, faceZ = NONE;
    for (let k = 0; k < BOX_AXES; k++) {
        if (!wroteFaceNormal(box, offset, k, ignoreZ)) continue;
        const nx = normal[AXIS_X], ny = normal[AXIS_Y], nz = normal[AXIS_Z];
        const depth = boxReachAlong(box, offset, nx, ny, nz) + radius + half * Math.abs(wx * nx + wy * ny + wz * nz) - Math.abs(tx * nx + ty * ny + tz * nz);
        if (depth >= faceDepth) continue;
        faceAxis = k;
        faceDepth = depth;
        faceX = nx;
        faceY = ny;
        faceZ = nz;
    }
    let edgeAxis = NO_AXIS, edgeDepth = Infinity, edgeX = NONE, edgeY = NONE, edgeZ = NONE;
    const edgeCandidates = ignoreZ ? PLANAR_EDGE_CANDIDATES : BOX_AXES;
    for (let k = 0; k < edgeCandidates; k++) {
        if (!wroteEdgeNormal(box, offset, k, wx, wy, wz, ignoreZ)) continue;
        const nx = normal[AXIS_X], ny = normal[AXIS_Y], nz = normal[AXIS_Z];
        const depth = boxReachAlong(box, offset, nx, ny, nz) + radius - Math.abs(tx * nx + ty * ny + tz * nz);
        if (depth >= edgeDepth) continue;
        edgeAxis = ignoreZ ? SEGMENT_NORMAL_AXIS : k;
        edgeDepth = depth;
        edgeX = nx;
        edgeY = ny;
        edgeZ = nz;
    }
    if (faceAxis === NO_AXIS && edgeAxis === NO_AXIS) return NO_MANIFOLD;
    const useEdge = edgeAxis !== NO_AXIS && (faceAxis === NO_AXIS || edgeClearlyShallower(edgeDepth, faceDepth));
    const x = useEdge ? edgeX : faceX, y = useEdge ? edgeY : faceY, z = useEdge ? edgeZ : faceZ, depth = useEdge ? edgeDepth : faceDepth;
    if (depth < 0) return NO_MANIFOLD;
    const sign = tx * x + ty * y + tz * z < 0 ? NEGATIVE : POSITIVE;
    if (!useEdge && faceIsFlat(box, offset, faceAxis, ignoreZ)) {
        const manifold = collideAlongFaceInto(out, c, oc, radius, half, box, offset, faceAxis, sign, UNBOUNDED_DEPTH, order, ignoreZ);
        if (manifold !== NO_MANIFOLD) return manifold;
    }
    const nx = x * sign, ny = y * sign, nz = z * sign;
    const manifold = out.openManifold(nx * order, ny * order, ignoreZ ? FLAT_Z : nz * order);
    addSegmentPoint(out, c, oc, s, depth, radius, nx, ny, nz, useEdge ? edgeFeature(edgeAxis) : CLOSEST_FEATURE, ignoreZ);
    return manifold;
}

function faceAlongEdgeContact(box: Float64Array, offset: number, s: number, nx: number, ny: number, nz: number, wx: number, wy: number, wz: number): number {
    let best = NO_AXIS, bestAlong = -Infinity;
    for (let k = 0; k < BOX_AXES; k++) {
        const along = inBox.coordinate(k, s), half = inBox.halves[k];
        if (along >= -half && along <= half) continue;
        const start = axisOffset(offset, k), facing = Math.abs(box[start + AXIS_X] * nx + box[start + AXIS_Y] * ny + box[start + AXIS_Z] * nz);
        if (facing <= bestAlong) continue;
        best = k;
        bestAlong = facing;
    }
    if (best === NO_AXIS) return NO_AXIS;
    const start = axisOffset(offset, best);
    return Math.abs(box[start + AXIS_X] * wx + box[start + AXIS_Y] * wy + box[start + AXIS_Z] * wz) <= PARALLEL_AXES_SINE ? best : NO_AXIS;
}

function collideCapsuleBoxInto(out: ContactManifolds, capsules: ShapeRecords, capsule: number, boxes: ShapeRecords, boxIndex: number,
                               order: number, ignoreZ: boolean): number {
    const c = capsules.boxes, oc = capsule * BOX_STRIDE, axis = oc + CAPSULE_AXIS, box = boxes.boxes, offset = boxIndex * BOX_STRIDE;
    const radius = capsules.radius[capsule], half = c[oc + CAPSULE_HALF];
    inBox.load(c, oc, box, offset);
    const s = inBox.closestParameter(half);
    let dx = 0, dy = 0, dz = 0, outsideAxes = 0, outsideAxis = NO_AXIS;
    for (let k = 0; k < BOX_AXES; k++) {
        const along = inBox.coordinate(k, s), gap = along - clamped(along, inBox.halves[k]);
        if (gap === 0) continue;
        const start = axisOffset(offset, k);
        outsideAxes++;
        outsideAxis = k;
        dx += box[start + AXIS_X] * gap;
        dy += box[start + AXIS_Y] * gap;
        dz += box[start + AXIS_Z] * gap;
    }
    if (ignoreZ) dz = FLAT_Z;
    const distanceSquared = dx * dx + dy * dy + dz * dz;
    if (distanceSquared > radius * radius) return NO_MANIFOLD;
    if (distanceSquared <= DIRECTIONLESS_UNITS * DIRECTIONLESS_UNITS) return collideSegmentInBoxInto(out, c, oc, radius, half, box, offset, s, order, ignoreZ);
    const distance = Math.sqrt(distanceSquared);
    const nx = dx / distance, ny = dy / distance, nz = dz / distance;
    const wx = c[axis + AXIS_X], wy = c[axis + AXIS_Y], wz = c[axis + AXIS_Z];
    const faceAxis = outsideAxes === FACE_REGION_AXES ? outsideAxis : faceAlongEdgeContact(box, offset, s, nx, ny, nz, wx, wy, wz);
    if (faceAxis !== NO_AXIS && faceIsFlat(box, offset, faceAxis, ignoreZ)) {
        const sign = inBox.coordinate(faceAxis, s) < 0 ? NEGATIVE : POSITIVE;
        const manifold = collideAlongFaceInto(out, c, oc, radius, half, box, offset, faceAxis, sign, radius, order, ignoreZ);
        if (manifold !== NO_MANIFOLD) return manifold;
    }
    const toMidpoint = (radius + distance) * HALF;
    const qx = c[oc + BOX_CENTRE_X] + wx * s, qy = c[oc + BOX_CENTRE_Y] + wy * s, qz = c[oc + BOX_CENTRE_Z] + wz * s;
    const manifold = out.openManifold(nx * order, ny * order, ignoreZ ? FLAT_Z : nz * order);
    out.addPoint(qx - nx * toMidpoint, qy - ny * toMidpoint, ignoreZ ? FLAT_Z : qz - nz * toMidpoint, radius - distance, CLOSEST_FEATURE);
    return manifold;
}

function collideCapsuleInto(out: ContactManifolds, capsules: ShapeRecords, capsule: number, others: ShapeRecords, other: number,
                            order: number, ignoreZ: boolean): number {
    const kind = others.kind[other];
    if (kind === SHAPE_SPHERE) return collideCapsuleSphereInto(out, capsules, capsule, others, other, order, ignoreZ);
    if (kind === SHAPE_CAPSULE) return collideCapsulesInto(out, capsules, capsule, others, other, order, ignoreZ);
    return collideCapsuleBoxInto(out, capsules, capsule, others, other, order, ignoreZ);
}

export function collideCapsulePairInto(out: ContactManifolds, a: ShapeRecords, ia: number, b: ShapeRecords, ib: number, ignoreZ: boolean): number {
    if (!scratchAllocated) allocateScratch();
    return a.kind[ia] === SHAPE_CAPSULE
        ? collideCapsuleInto(out, a, ia, b, ib, CAPSULE_AS_A, ignoreZ)
        : collideCapsuleInto(out, b, ib, a, ia, CAPSULE_AS_B, ignoreZ);
}
