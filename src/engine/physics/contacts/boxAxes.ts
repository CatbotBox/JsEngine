import {AXIS_X, AXIS_Y, AXIS_Z, BOX_AXIS_0, BOX_AXIS_1, BOX_HALF_0} from "../shapes/box";

export const BOX_AXES = 3;
export const PLANAR_AXIS_LENGTH = 1e-6;

const FIRST_AXIS = 0;

export function axisOffset(offset: number, axis: number): number {
    return offset + BOX_AXIS_0 + axis * (BOX_AXIS_1 - BOX_AXIS_0);
}

export function halfExtent(box: Float64Array, offset: number, axis: number): number {
    return box[offset + BOX_HALF_0 + axis];
}

export function nextAxis(axis: number): number {
    return axis === BOX_AXES - 1 ? FIRST_AXIS : axis + 1;
}

export function alongAxis(box: Float64Array, axisStart: number, x: number, y: number, z: number): number {
    return box[axisStart + AXIS_X] * x + box[axisStart + AXIS_Y] * y + box[axisStart + AXIS_Z] * z;
}

export function boxReachAlong(box: Float64Array, offset: number, nx: number, ny: number, nz: number): number {
    let reach = 0;
    for (let k = 0; k < BOX_AXES; k++) reach += halfExtent(box, offset, k) * Math.abs(alongAxis(box, axisOffset(offset, k), nx, ny, nz));
    return reach;
}
