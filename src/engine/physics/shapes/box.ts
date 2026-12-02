import {writeAabb} from "./aabb";

export const BOX_CENTRE_X = 0, BOX_CENTRE_Y = 1, BOX_CENTRE_Z = 2;
export const BOX_AXIS_0 = 3, BOX_AXIS_1 = 6, BOX_AXIS_2 = 9;
export const BOX_AXIS_STRIDE = 3;
export const BOX_HALF_0 = 12, BOX_HALF_1 = 13, BOX_HALF_2 = 14;
export const BOX_STRIDE = 15;
export const AXIS_X = 0, AXIS_Y = 1, AXIS_Z = 2;

const UNIT = 1, NONE = 0;

export function writeAlignedBox(box: Float64Array, offset: number, x: number, y: number, z: number, halfX: number, halfY: number, halfZ: number): void {
    box[offset + BOX_CENTRE_X] = x;
    box[offset + BOX_CENTRE_Y] = y;
    box[offset + BOX_CENTRE_Z] = z;
    writeAxis(box, offset + BOX_AXIS_0, UNIT, NONE, NONE);
    writeAxis(box, offset + BOX_AXIS_1, NONE, UNIT, NONE);
    writeAxis(box, offset + BOX_AXIS_2, NONE, NONE, UNIT);
    box[offset + BOX_HALF_0] = halfX;
    box[offset + BOX_HALF_1] = halfY;
    box[offset + BOX_HALF_2] = halfZ;
}

export function writeAxis(box: Float64Array, axisOffset: number, x: number, y: number, z: number): void {
    box[axisOffset + AXIS_X] = x;
    box[axisOffset + AXIS_Y] = y;
    box[axisOffset + AXIS_Z] = z;
}

export function writeBoxBounds(box: Float64Array, offset: number, out: Float64Array, outOffset: number): void {
    const a = offset + BOX_AXIS_0, b = offset + BOX_AXIS_1, c = offset + BOX_AXIS_2;
    const halfA = box[offset + BOX_HALF_0], halfB = box[offset + BOX_HALF_1], halfC = box[offset + BOX_HALF_2];
    const extentX = halfA * Math.abs(box[a + AXIS_X]) + halfB * Math.abs(box[b + AXIS_X]) + halfC * Math.abs(box[c + AXIS_X]);
    const extentY = halfA * Math.abs(box[a + AXIS_Y]) + halfB * Math.abs(box[b + AXIS_Y]) + halfC * Math.abs(box[c + AXIS_Y]);
    const extentZ = halfA * Math.abs(box[a + AXIS_Z]) + halfB * Math.abs(box[b + AXIS_Z]) + halfC * Math.abs(box[c + AXIS_Z]);
    const x = box[offset + BOX_CENTRE_X], y = box[offset + BOX_CENTRE_Y], z = box[offset + BOX_CENTRE_Z];
    writeAabb(out, outOffset, x - extentX, y - extentY, z - extentZ, x + extentX, y + extentY, z + extentZ);
}
