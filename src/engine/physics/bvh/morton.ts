import {AABB_MAX_X, AABB_MAX_Y, AABB_MAX_Z, AABB_MIN_X, AABB_MIN_Y, AABB_MIN_Z, AABB_STRIDE} from "../../datatypes/aabb";

const MORTON_BITS_PER_AXIS = 10;
const MORTON_AXES = 3;
export const MORTON_CODE_BITS = MORTON_BITS_PER_AXIS * MORTON_AXES;
const MORTON_AXIS_MAX = (1 << MORTON_BITS_PER_AXIS) - 1;
const X_SHIFT = 2, Y_SHIFT = 1;
const SPREAD_16 = 0x00010001, KEEP_16 = 0xff0000ff;
const SPREAD_8 = 0x00000101, KEEP_8 = 0x0f00f00f;
const SPREAD_4 = 0x00000011, KEEP_4 = 0xc30c30c3;
const SPREAD_2 = 0x00000005, KEEP_2 = 0x49249249;

function spreadBits10(value: number): number {
    let v = Math.imul(value, SPREAD_16) & KEEP_16;
    v = Math.imul(v, SPREAD_8) & KEEP_8;
    v = Math.imul(v, SPREAD_4) & KEEP_4;
    return Math.imul(v, SPREAD_2) & KEEP_2;
}

function quantised(value: number, min: number, scale: number): number {
    const q = Math.floor((value - min) * scale);
    return q < 0 ? 0 : q > MORTON_AXIS_MAX ? MORTON_AXIS_MAX : q;
}

function scaleOver(min: number, max: number): number {
    return max > min ? MORTON_AXIS_MAX / (max - min) : 0;
}

export function writeMortonCodes(bounds: Float64Array, items: Int32Array, count: number, codes: Uint32Array, sortedItems: Int32Array): void {
    let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    for (let k = 0; k < count; k++) {
        const o = items[k] * AABB_STRIDE;
        const x = bounds[o + AABB_MIN_X] + bounds[o + AABB_MAX_X];
        const y = bounds[o + AABB_MIN_Y] + bounds[o + AABB_MAX_Y];
        const z = bounds[o + AABB_MIN_Z] + bounds[o + AABB_MAX_Z];
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        if (z < minZ) minZ = z;
        if (z > maxZ) maxZ = z;
    }
    const scaleX = scaleOver(minX, maxX), scaleY = scaleOver(minY, maxY), scaleZ = scaleOver(minZ, maxZ);
    for (let k = 0; k < count; k++) {
        const item = items[k], o = item * AABB_STRIDE;
        codes[k] = ((spreadBits10(quantised(bounds[o + AABB_MIN_X] + bounds[o + AABB_MAX_X], minX, scaleX)) << X_SHIFT)
            | (spreadBits10(quantised(bounds[o + AABB_MIN_Y] + bounds[o + AABB_MAX_Y], minY, scaleY)) << Y_SHIFT)
            | spreadBits10(quantised(bounds[o + AABB_MIN_Z] + bounds[o + AABB_MAX_Z], minZ, scaleZ))) >>> 0;
        sortedItems[k] = item;
    }
}
