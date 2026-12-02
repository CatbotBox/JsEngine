import {AXIS_X, AXIS_Y, AXIS_Z, BOX_CENTRE_X, BOX_CENTRE_Y, BOX_CENTRE_Z, BOX_STRIDE} from "../shapes/box";
import type {ShapeRecords} from "../shapeRecords";
import {alongAxis, axisOffset, BOX_AXES, boxReachAlong, halfExtent, PLANAR_AXIS_LENGTH} from "./boxAxes";
import {FLAT_Z} from "./contactCandidates";
import {SPHERE_FEATURE} from "./contactFeatures";
import {NO_MANIFOLD} from "./contactManifolds";
import type {ContactManifolds} from "./contactManifolds";
import {HALF} from "../../math/units";

export const SPHERE_AS_A = -1, SPHERE_AS_B = 1;

const COINCIDENT_NORMAL_X = 0, COINCIDENT_NORMAL_Y = 1, COINCIDENT_NORMAL_Z = 0;
const POSITIVE = 1, NEGATIVE = -1;
const NO_AXIS = -1;

let exitNormal: Float64Array;
let exitNormalAllocated = false;

function clamped(value: number, half: number): number {
    return value < -half ? -half : value > half ? half : value;
}

export function collideSpheresInto(out: ContactManifolds, a: ShapeRecords, ia: number, b: ShapeRecords, ib: number, ignoreZ: boolean): number {
    const oa = ia * BOX_STRIDE, ob = ib * BOX_STRIDE, ca = a.boxes, cb = b.boxes;
    const radiusA = a.radius[ia], radiusB = b.radius[ib], reach = radiusA + radiusB;
    const ax = ca[oa + BOX_CENTRE_X], ay = ca[oa + BOX_CENTRE_Y], az = ca[oa + BOX_CENTRE_Z];
    const bx = cb[ob + BOX_CENTRE_X], by = cb[ob + BOX_CENTRE_Y], bz = cb[ob + BOX_CENTRE_Z];
    const dx = bx - ax, dy = by - ay, dz = ignoreZ ? FLAT_Z : bz - az;
    const distanceSquared = dx * dx + dy * dy + dz * dz;
    if (distanceSquared > reach * reach) return NO_MANIFOLD;
    const distance = Math.sqrt(distanceSquared);
    let nx = COINCIDENT_NORMAL_X, ny = COINCIDENT_NORMAL_Y, nz = COINCIDENT_NORMAL_Z;
    if (distance > 0) {
        nx = dx / distance;
        ny = dy / distance;
        nz = dz / distance;
    }
    const shift = (radiusA - radiusB) * HALF;
    const manifold = out.openManifold(nx, ny, ignoreZ ? FLAT_Z : nz);
    out.addPoint((ax + bx) * HALF + nx * shift, (ay + by) * HALF + ny * shift, ignoreZ ? FLAT_Z : (az + bz) * HALF + nz * shift,
        reach - distance, SPHERE_FEATURE);
    return manifold;
}

function wroteExitNormal(box: Float64Array, offset: number, axis: number, ignoreZ: boolean): boolean {
    const start = axisOffset(offset, axis);
    const x = box[start + AXIS_X], y = box[start + AXIS_Y];
    if (!ignoreZ) {
        exitNormal[AXIS_X] = x;
        exitNormal[AXIS_Y] = y;
        exitNormal[AXIS_Z] = box[start + AXIS_Z];
        return true;
    }
    const length = Math.sqrt(x * x + y * y);
    if (length < PLANAR_AXIS_LENGTH) return false;
    exitNormal[AXIS_X] = x / length;
    exitNormal[AXIS_Y] = y / length;
    exitNormal[AXIS_Z] = FLAT_Z;
    return true;
}

function nearestExitAxis(box: Float64Array, offset: number, rx: number, ry: number, rz: number, ignoreZ: boolean): number {
    let best = NO_AXIS, bestGap = Infinity;
    for (let k = 0; k < BOX_AXES; k++) {
        if (!wroteExitNormal(box, offset, k, ignoreZ)) continue;
        const along = rx * exitNormal[AXIS_X] + ry * exitNormal[AXIS_Y] + rz * exitNormal[AXIS_Z];
        const reach = ignoreZ ? boxReachAlong(box, offset, exitNormal[AXIS_X], exitNormal[AXIS_Y], exitNormal[AXIS_Z]) : halfExtent(box, offset, k);
        const gap = reach - Math.abs(along);
        if (gap < bestGap) {
            bestGap = gap;
            best = k;
        }
    }
    return best;
}

function collideCentreInsideInto(out: ContactManifolds, box: Float64Array, offset: number, sx: number, sy: number, sz: number, radius: number,
                                 order: number, ignoreZ: boolean): number {
    if (!exitNormalAllocated) {
        exitNormal = new Float64Array(BOX_AXES);
        exitNormalAllocated = true;
    }
    const rx = sx - box[offset + BOX_CENTRE_X], ry = sy - box[offset + BOX_CENTRE_Y], rz = ignoreZ ? FLAT_Z : sz - box[offset + BOX_CENTRE_Z];
    const axis = nearestExitAxis(box, offset, rx, ry, rz, ignoreZ);
    if (axis === NO_AXIS) return NO_MANIFOLD;
    wroteExitNormal(box, offset, axis, ignoreZ);
    const along = rx * exitNormal[AXIS_X] + ry * exitNormal[AXIS_Y] + rz * exitNormal[AXIS_Z];
    const reach = ignoreZ ? boxReachAlong(box, offset, exitNormal[AXIS_X], exitNormal[AXIS_Y], exitNormal[AXIS_Z]) : halfExtent(box, offset, axis);
    const gap = reach - Math.abs(along), side = along < 0 ? NEGATIVE : POSITIVE;
    const nx = exitNormal[AXIS_X] * side, ny = exitNormal[AXIS_Y] * side, nz = exitNormal[AXIS_Z] * side;
    const toMidpoint = (gap - radius) * HALF;
    const manifold = out.openManifold(nx * order, ny * order, ignoreZ ? FLAT_Z : nz * order);
    out.addPoint(sx + nx * toMidpoint, sy + ny * toMidpoint, ignoreZ ? FLAT_Z : sz + nz * toMidpoint, gap + radius, SPHERE_FEATURE);
    return manifold;
}

export function collideSphereBoxInto(out: ContactManifolds, spheres: ShapeRecords, sphereIndex: number, boxes: ShapeRecords, boxIndex: number,
                                     order: number, ignoreZ: boolean): number {
    const os = sphereIndex * BOX_STRIDE, centres = spheres.boxes, radius = spheres.radius[sphereIndex];
    const sx = centres[os + BOX_CENTRE_X], sy = centres[os + BOX_CENTRE_Y], sz = centres[os + BOX_CENTRE_Z];
    const box = boxes.boxes, offset = boxIndex * BOX_STRIDE;
    const cx = box[offset + BOX_CENTRE_X], cy = box[offset + BOX_CENTRE_Y], cz = box[offset + BOX_CENTRE_Z];
    const rx = sx - cx, ry = sy - cy, rz = sz - cz;
    let qx = cx, qy = cy, qz = cz;
    for (let k = 0; k < BOX_AXES; k++) {
        const start = axisOffset(offset, k);
        const along = clamped(alongAxis(box, start, rx, ry, rz), halfExtent(box, offset, k));
        qx += box[start + AXIS_X] * along;
        qy += box[start + AXIS_Y] * along;
        qz += box[start + AXIS_Z] * along;
    }
    const dx = sx - qx, dy = sy - qy, dz = ignoreZ ? FLAT_Z : sz - qz;
    const distanceSquared = dx * dx + dy * dy + dz * dz;
    if (distanceSquared > radius * radius) return NO_MANIFOLD;
    if (distanceSquared === 0) return collideCentreInsideInto(out, box, offset, sx, sy, sz, radius, order, ignoreZ);
    const distance = Math.sqrt(distanceSquared);
    const nx = dx / distance, ny = dy / distance, nz = dz / distance;
    const toMidpoint = (distance + radius) * HALF;
    const manifold = out.openManifold(nx * order, ny * order, ignoreZ ? FLAT_Z : nz * order);
    out.addPoint(sx - nx * toMidpoint, sy - ny * toMidpoint, ignoreZ ? FLAT_Z : sz - nz * toMidpoint, radius - distance, SPHERE_FEATURE);
    return manifold;
}
