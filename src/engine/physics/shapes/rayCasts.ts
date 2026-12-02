import {AABB_MAX_X, AABB_MAX_Y, AABB_MAX_Z, AABB_MIN_X, AABB_MIN_Y, AABB_MIN_Z} from "../../datatypes/aabb";
import {AXIS_X, AXIS_Y, AXIS_Z, BOX_AXIS_0, BOX_AXIS_1, BOX_AXIS_2, BOX_CENTRE_X, BOX_CENTRE_Y, BOX_CENTRE_Z, BOX_HALF_0, BOX_HALF_1, BOX_HALF_2} from "./box";

export const NO_HIT = -1;

const BELOW = -1, WITHIN = 0, ABOVE = 1;
const FACE_REGION_SIDES = 1;

export function hitWithin(distance: number, limit: number): number {
    return distance <= limit && distance !== Infinity ? distance : NO_HIT;
}

function sideOf(value: number, lo: number, hi: number): number {
    return value < lo ? BELOW : value > hi ? ABOVE : WITHIN;
}

export function nearestOf(a: number, b: number): number {
    if (a === NO_HIT) return b;
    if (b === NO_HIT) return a;
    return a < b ? a : b;
}

function alongAxis(box: Float64Array, axis: number, x: number, y: number, z: number): number {
    return box[axis + AXIS_X] * x + box[axis + AXIS_Y] * y + box[axis + AXIS_Z] * z;
}

export function slabEntry(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number,
                          minX: number, minY: number, minZ: number, maxX: number, maxY: number, maxZ: number, limit: number): number {
    let near = 0, far = limit;
    if (dx === 0) {
        if (ox < minX || ox > maxX) return NO_HIT;
    } else {
        const a = (minX - ox) / dx, b = (maxX - ox) / dx;
        if (a < b) {
            if (a > near) near = a;
            if (b < far) far = b;
        } else {
            if (b > near) near = b;
            if (a < far) far = a;
        }
        if (near > far) return NO_HIT;
    }
    if (dy === 0) {
        if (oy < minY || oy > maxY) return NO_HIT;
    } else {
        const a = (minY - oy) / dy, b = (maxY - oy) / dy;
        if (a < b) {
            if (a > near) near = a;
            if (b < far) far = b;
        } else {
            if (b > near) near = b;
            if (a < far) far = a;
        }
        if (near > far) return NO_HIT;
    }
    if (dz === 0) {
        if (oz < minZ || oz > maxZ) return NO_HIT;
    } else {
        const a = (minZ - oz) / dz, b = (maxZ - oz) / dz;
        if (a < b) {
            if (a > near) near = a;
            if (b < far) far = b;
        } else {
            if (b > near) near = b;
            if (a < far) far = a;
        }
        if (near > far) return NO_HIT;
    }
    return hitWithin(near, limit);
}

export function sphereDistance(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, limit: number,
                               cx: number, cy: number, cz: number, radius: number): number {
    const mx = ox - cx, my = oy - cy, mz = oz - cz;
    const c = mx * mx + my * my + mz * mz - radius * radius;
    if (c <= 0) return 0;
    const b = mx * dx + my * dy + mz * dz;
    if (b >= 0) return NO_HIT;
    const qx = my * dz - mz * dy, qy = mz * dx - mx * dz, qz = mx * dy - my * dx;
    const disc = (dx * dx + dy * dy + dz * dz) * radius * radius - (qx * qx + qy * qy + qz * qz);
    if (disc < 0) return NO_HIT;
    return hitWithin(c / (Math.sqrt(disc) - b), limit);
}

function edgeCapsuleDistance(pa: number, pb: number, pk: number, va: number, vb: number, vk: number,
                             edgeA: number, edgeB: number, loK: number, hiK: number, radius: number, limit: number): number {
    const ma = pa - edgeA, mb = pb - edgeB;
    const c = ma * ma + mb * mb - radius * radius;
    let distance = 0;
    if (c > 0) {
        const b = ma * va + mb * vb;
        if (b >= 0) return NO_HIT;
        const cross = ma * vb - mb * va;
        const disc = (va * va + vb * vb) * radius * radius - cross * cross;
        if (disc < 0) return NO_HIT;
        distance = c / (Math.sqrt(disc) - b);
    }
    const k = pk + vk * distance;
    if (k < loK) return sphereDistance(pa, pb, pk, va, vb, vk, limit, edgeA, edgeB, loK, radius);
    if (k > hiK) return sphereDistance(pa, pb, pk, va, vb, vk, limit, edgeA, edgeB, hiK, radius);
    return hitWithin(distance, limit);
}

function roundedBoxDistance(px: number, py: number, pz: number, vx: number, vy: number, vz: number,
                            loX: number, loY: number, loZ: number, hiX: number, hiY: number, hiZ: number, radius: number, limit: number): number {
    const entry = slabEntry(px, py, pz, vx, vy, vz, loX - radius, loY - radius, loZ - radius, hiX + radius, hiY + radius, hiZ + radius, limit);
    if (entry === NO_HIT) return NO_HIT;
    const sideX = sideOf(px + vx * entry, loX, hiX), sideY = sideOf(py + vy * entry, loY, hiY), sideZ = sideOf(pz + vz * entry, loZ, hiZ);
    const sidesOutside = Math.abs(sideX) + Math.abs(sideY) + Math.abs(sideZ);
    if (sidesOutside <= FACE_REGION_SIDES) return entry;
    const cornerX = sideX === BELOW ? loX : hiX, cornerY = sideY === BELOW ? loY : hiY, cornerZ = sideZ === BELOW ? loZ : hiZ;
    if (sideX === WITHIN) return edgeCapsuleDistance(py, pz, px, vy, vz, vx, cornerY, cornerZ, loX, hiX, radius, limit);
    if (sideY === WITHIN) return edgeCapsuleDistance(px, pz, py, vx, vz, vy, cornerX, cornerZ, loY, hiY, radius, limit);
    if (sideZ === WITHIN) return edgeCapsuleDistance(px, py, pz, vx, vy, vz, cornerX, cornerY, loZ, hiZ, radius, limit);
    const alongX = edgeCapsuleDistance(py, pz, px, vy, vz, vx, cornerY, cornerZ, loX, hiX, radius, limit);
    const alongY = edgeCapsuleDistance(px, pz, py, vx, vz, vy, cornerX, cornerZ, loY, hiY, radius, limit);
    const alongZ = edgeCapsuleDistance(px, py, pz, vx, vy, vz, cornerX, cornerY, loZ, hiZ, radius, limit);
    return nearestOf(nearestOf(alongX, alongY), alongZ);
}

export function rayAabbDistance(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, limit: number, bounds: Float64Array, offset: number): number {
    return slabEntry(ox, oy, oz, dx, dy, dz, bounds[offset + AABB_MIN_X], bounds[offset + AABB_MIN_Y], bounds[offset + AABB_MIN_Z],
        bounds[offset + AABB_MAX_X], bounds[offset + AABB_MAX_Y], bounds[offset + AABB_MAX_Z], limit);
}

export function sphereCastAabbDistance(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, radius: number, limit: number, bounds: Float64Array, offset: number): number {
    if (radius === 0) return rayAabbDistance(ox, oy, oz, dx, dy, dz, limit, bounds, offset);
    return roundedBoxDistance(ox, oy, oz, dx, dy, dz, bounds[offset + AABB_MIN_X], bounds[offset + AABB_MIN_Y], bounds[offset + AABB_MIN_Z],
        bounds[offset + AABB_MAX_X], bounds[offset + AABB_MAX_Y], bounds[offset + AABB_MAX_Z], radius, limit);
}

export function rayBoxDistance(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, limit: number, box: Float64Array, offset: number): number {
    const rx = ox - box[offset + BOX_CENTRE_X], ry = oy - box[offset + BOX_CENTRE_Y], rz = oz - box[offset + BOX_CENTRE_Z];
    const a0 = offset + BOX_AXIS_0, a1 = offset + BOX_AXIS_1, a2 = offset + BOX_AXIS_2;
    const h0 = box[offset + BOX_HALF_0], h1 = box[offset + BOX_HALF_1], h2 = box[offset + BOX_HALF_2];
    return slabEntry(alongAxis(box, a0, rx, ry, rz), alongAxis(box, a1, rx, ry, rz), alongAxis(box, a2, rx, ry, rz),
        alongAxis(box, a0, dx, dy, dz), alongAxis(box, a1, dx, dy, dz), alongAxis(box, a2, dx, dy, dz), -h0, -h1, -h2, h0, h1, h2, limit);
}

export function sphereCastBoxDistance(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, radius: number, limit: number, box: Float64Array, offset: number): number {
    if (radius === 0) return rayBoxDistance(ox, oy, oz, dx, dy, dz, limit, box, offset);
    const rx = ox - box[offset + BOX_CENTRE_X], ry = oy - box[offset + BOX_CENTRE_Y], rz = oz - box[offset + BOX_CENTRE_Z];
    const a0 = offset + BOX_AXIS_0, a1 = offset + BOX_AXIS_1, a2 = offset + BOX_AXIS_2;
    const h0 = box[offset + BOX_HALF_0], h1 = box[offset + BOX_HALF_1], h2 = box[offset + BOX_HALF_2];
    return roundedBoxDistance(alongAxis(box, a0, rx, ry, rz), alongAxis(box, a1, rx, ry, rz), alongAxis(box, a2, rx, ry, rz),
        alongAxis(box, a0, dx, dy, dz), alongAxis(box, a1, dx, dy, dz), alongAxis(box, a2, dx, dy, dz), -h0, -h1, -h2, h0, h1, h2, radius, limit);
}
