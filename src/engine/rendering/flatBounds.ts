import {AABB_MAX_X, AABB_MAX_Y, AABB_MAX_Z, AABB_MIN_X, AABB_MIN_Y, AABB_MIN_Z, AABB_STRIDE} from "../datatypes/aabb";

const CENTER_FRACTION = 0.5;
const FLAT_Z_MIN = 0;
const FLAT_Z_MAX = 1;

export function writeFlatBounds(bounds: Float32Array, row: number, sizeX: number, sizeY: number): boolean {
    const x0 = -CENTER_FRACTION * sizeX;
    const y0 = -CENTER_FRACTION * sizeY;
    const x1 = x0 + sizeX;
    const y1 = y0 + sizeY;

    const xMin = Math.min(x0, x1), xMax = Math.max(x0, x1);
    const yMin = Math.min(y0, y1), yMax = Math.max(y0, y1);

    const b = row * AABB_STRIDE;
    if (bounds[b + AABB_MIN_X] === xMin && bounds[b + AABB_MIN_Y] === yMin && bounds[b + AABB_MIN_Z] === FLAT_Z_MIN
        && bounds[b + AABB_MAX_X] === xMax && bounds[b + AABB_MAX_Y] === yMax && bounds[b + AABB_MAX_Z] === FLAT_Z_MAX) {
        return false;
    }
    bounds[b + AABB_MIN_X] = xMin;
    bounds[b + AABB_MIN_Y] = yMin;
    bounds[b + AABB_MIN_Z] = FLAT_Z_MIN;
    bounds[b + AABB_MAX_X] = xMax;
    bounds[b + AABB_MAX_Y] = yMax;
    bounds[b + AABB_MAX_Z] = FLAT_Z_MAX;
    return true;
}
