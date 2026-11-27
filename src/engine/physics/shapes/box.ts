import {MAT4_ELEMENT, MAT4_TRANSLATION_X, MAT4_TRANSLATION_Y, MAT4_TRANSLATION_Z} from "../../math/mat4Layout";
import {writeAabb} from "./aabb";

export const BOX_CENTRE_X = 0, BOX_CENTRE_Y = 1, BOX_CENTRE_Z = 2;
export const BOX_AXIS_0 = 3, BOX_AXIS_1 = 6, BOX_AXIS_2 = 9;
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

export function boxBounds(matrix: Float32Array, offset: number, halfX: number, halfY: number, halfZ: number, out: Float64Array, outOffset: number): void {
    const m = matrix, o = offset;
    const extentX = Math.abs(m[o + MAT4_ELEMENT.m00]) * halfX + Math.abs(m[o + MAT4_ELEMENT.m01]) * halfY + Math.abs(m[o + MAT4_ELEMENT.m02]) * halfZ;
    const extentY = Math.abs(m[o + MAT4_ELEMENT.m10]) * halfX + Math.abs(m[o + MAT4_ELEMENT.m11]) * halfY + Math.abs(m[o + MAT4_ELEMENT.m12]) * halfZ;
    const extentZ = Math.abs(m[o + MAT4_ELEMENT.m20]) * halfX + Math.abs(m[o + MAT4_ELEMENT.m21]) * halfY + Math.abs(m[o + MAT4_ELEMENT.m22]) * halfZ;
    const x = m[o + MAT4_TRANSLATION_X], y = m[o + MAT4_TRANSLATION_Y], z = m[o + MAT4_TRANSLATION_Z];
    writeAabb(out, outOffset, x - extentX, y - extentY, z - extentZ, x + extentX, y + extentY, z + extentZ);
}
