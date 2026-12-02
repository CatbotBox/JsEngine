import {AABB_MAX_X, AABB_MAX_Y, AABB_MAX_Z, AABB_MIN_X, AABB_MIN_Y, AABB_MIN_Z, AABB_STRIDE} from "../../datatypes/aabb";

export function aabbOverlapsAabb(a: Float64Array, aOffset: number, b: Float64Array, bOffset: number): boolean {
    return a[aOffset + AABB_MIN_X] <= b[bOffset + AABB_MAX_X] && b[bOffset + AABB_MIN_X] <= a[aOffset + AABB_MAX_X]
        && a[aOffset + AABB_MIN_Y] <= b[bOffset + AABB_MAX_Y] && b[bOffset + AABB_MIN_Y] <= a[aOffset + AABB_MAX_Y]
        && a[aOffset + AABB_MIN_Z] <= b[bOffset + AABB_MAX_Z] && b[bOffset + AABB_MIN_Z] <= a[aOffset + AABB_MAX_Z];
}

export function aabbEqualsAabb(a: Float64Array, aOffset: number, b: Float64Array, bOffset: number): boolean {
    for (let k = 0; k < AABB_STRIDE; k++) if (a[aOffset + k] !== b[bOffset + k]) return false;
    return true;
}

export function sphereOverlapsAabb(x: number, y: number, z: number, radius: number, bounds: Float64Array, offset: number): boolean {
    const minX = bounds[offset + AABB_MIN_X], maxX = bounds[offset + AABB_MAX_X];
    const minY = bounds[offset + AABB_MIN_Y], maxY = bounds[offset + AABB_MAX_Y];
    const minZ = bounds[offset + AABB_MIN_Z], maxZ = bounds[offset + AABB_MAX_Z];
    const dx = (x < minX ? minX : x > maxX ? maxX : x) - x;
    const dy = (y < minY ? minY : y > maxY ? maxY : y) - y;
    const dz = (z < minZ ? minZ : z > maxZ ? maxZ : z) - z;
    return dx * dx + dy * dy + dz * dz <= radius * radius;
}

export function aabbContainsPoint(bounds: Float64Array, offset: number, x: number, y: number, z: number): boolean {
    return bounds[offset + AABB_MIN_X] <= x && x <= bounds[offset + AABB_MAX_X]
        && bounds[offset + AABB_MIN_Y] <= y && y <= bounds[offset + AABB_MAX_Y]
        && bounds[offset + AABB_MIN_Z] <= z && z <= bounds[offset + AABB_MAX_Z];
}

export function writeAabb(bounds: Float64Array, offset: number, minX: number, minY: number, minZ: number, maxX: number, maxY: number, maxZ: number): void {
    bounds[offset + AABB_MIN_X] = minX;
    bounds[offset + AABB_MIN_Y] = minY;
    bounds[offset + AABB_MIN_Z] = minZ;
    bounds[offset + AABB_MAX_X] = maxX;
    bounds[offset + AABB_MAX_Y] = maxY;
    bounds[offset + AABB_MAX_Z] = maxZ;
}

export function copyAabb(bounds: Float64Array, offset: number, from: Float64Array, fromOffset: number): void {
    for (let k = 0; k < AABB_STRIDE; k++) bounds[offset + k] = from[fromOffset + k];
}

export function writeEmptyAabb(bounds: Float64Array, offset: number): void {
    writeAabb(bounds, offset, Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity);
}

export function growAabbToInclude(bounds: Float64Array, offset: number, other: Float64Array, otherOffset: number): void {
    if (other[otherOffset + AABB_MIN_X] < bounds[offset + AABB_MIN_X]) bounds[offset + AABB_MIN_X] = other[otherOffset + AABB_MIN_X];
    if (other[otherOffset + AABB_MIN_Y] < bounds[offset + AABB_MIN_Y]) bounds[offset + AABB_MIN_Y] = other[otherOffset + AABB_MIN_Y];
    if (other[otherOffset + AABB_MIN_Z] < bounds[offset + AABB_MIN_Z]) bounds[offset + AABB_MIN_Z] = other[otherOffset + AABB_MIN_Z];
    if (other[otherOffset + AABB_MAX_X] > bounds[offset + AABB_MAX_X]) bounds[offset + AABB_MAX_X] = other[otherOffset + AABB_MAX_X];
    if (other[otherOffset + AABB_MAX_Y] > bounds[offset + AABB_MAX_Y]) bounds[offset + AABB_MAX_Y] = other[otherOffset + AABB_MAX_Y];
    if (other[otherOffset + AABB_MAX_Z] > bounds[offset + AABB_MAX_Z]) bounds[offset + AABB_MAX_Z] = other[otherOffset + AABB_MAX_Z];
}
