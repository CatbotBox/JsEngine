import {AABB_MAX_X, AABB_MAX_Y, AABB_MAX_Z, AABB_MIN_X, AABB_MIN_Y, AABB_MIN_Z, AABB_STRIDE} from "../../src/engine/datatypes/aabb";
import {SHAPE_SPHERE} from "./colliderSet";
import type {ColliderSet} from "./colliderSet";

export function aabbsOverlap(bounds: Float64Array, a: number, b: number): boolean {
    const oa = a * AABB_STRIDE, ob = b * AABB_STRIDE;
    return bounds[oa + AABB_MIN_X] <= bounds[ob + AABB_MAX_X] && bounds[ob + AABB_MIN_X] <= bounds[oa + AABB_MAX_X]
        && bounds[oa + AABB_MIN_Y] <= bounds[ob + AABB_MAX_Y] && bounds[ob + AABB_MIN_Y] <= bounds[oa + AABB_MAX_Y]
        && bounds[oa + AABB_MIN_Z] <= bounds[ob + AABB_MAX_Z] && bounds[ob + AABB_MIN_Z] <= bounds[oa + AABB_MAX_Z];
}

export function sphereOverlapsAabb(bounds: Float64Array, index: number, x: number, y: number, z: number, radius: number): boolean {
    const o = index * AABB_STRIDE;
    const minX = bounds[o + AABB_MIN_X], maxX = bounds[o + AABB_MAX_X];
    const minY = bounds[o + AABB_MIN_Y], maxY = bounds[o + AABB_MAX_Y];
    const minZ = bounds[o + AABB_MIN_Z], maxZ = bounds[o + AABB_MAX_Z];
    const dx = (x < minX ? minX : x > maxX ? maxX : x) - x;
    const dy = (y < minY ? minY : y > maxY ? maxY : y) - y;
    const dz = (z < minZ ? minZ : z > maxZ ? maxZ : z) - z;
    return dx * dx + dy * dy + dz * dz <= radius * radius;
}

export function spheresOverlap(ax: number, ay: number, az: number, aRadius: number, bx: number, by: number, bz: number, bRadius: number): boolean {
    const dx = ax - bx, dy = ay - by, dz = az - bz;
    const reach = aRadius + bRadius;
    return dx * dx + dy * dy + dz * dz <= reach * reach;
}

export function shapesOverlap(set: ColliderSet, a: number, b: number): boolean {
    const aIsSphere = set.shape[a] === SHAPE_SPHERE, bIsSphere = set.shape[b] === SHAPE_SPHERE;
    if (aIsSphere && bIsSphere) {
        return spheresOverlap(set.x[a], set.y[a], set.z[a], set.radius[a], set.x[b], set.y[b], set.z[b], set.radius[b]);
    }
    if (aIsSphere) return sphereOverlapsAabb(set.bounds, b, set.x[a], set.y[a], set.z[a], set.radius[a]);
    if (bIsSphere) return sphereOverlapsAabb(set.bounds, a, set.x[b], set.y[b], set.z[b], set.radius[b]);
    return true;
}

export function itemsOverlap(set: ColliderSet, a: number, b: number): boolean {
    return aabbsOverlap(set.bounds, a, b) && shapesOverlap(set, a, b);
}

export function sphereOverlapsShape(set: ColliderSet, item: number, x: number, y: number, z: number, radius: number): boolean {
    return set.shape[item] !== SHAPE_SPHERE || spheresOverlap(x, y, z, radius, set.x[item], set.y[item], set.z[item], set.radius[item]);
}

export function sphereOverlapsItem(set: ColliderSet, item: number, x: number, y: number, z: number, radius: number): boolean {
    return sphereOverlapsAabb(set.bounds, item, x, y, z, radius) && sphereOverlapsShape(set, item, x, y, z, radius);
}
