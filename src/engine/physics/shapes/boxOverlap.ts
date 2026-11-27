import {AXIS_X, AXIS_Y, AXIS_Z, BOX_AXIS_0, BOX_AXIS_1, BOX_AXIS_2, BOX_CENTRE_X, BOX_CENTRE_Y, BOX_CENTRE_Z, BOX_HALF_0, BOX_HALF_1, BOX_HALF_2} from "./box";

const PARALLEL_EDGE_EPSILON = 1e-6;

function dot(box: Float64Array, axis: number, x: number, y: number, z: number): number {
    return box[axis + AXIS_X] * x + box[axis + AXIS_Y] * y + box[axis + AXIS_Z] * z;
}

function axesDot(a: Float64Array, aAxis: number, b: Float64Array, bAxis: number): number {
    return dot(a, aAxis, b[bAxis + AXIS_X], b[bAxis + AXIS_Y], b[bAxis + AXIS_Z]);
}

function clamped(value: number, half: number): number {
    return value < -half ? -half : value > half ? half : value;
}

export function sphereOverlapsBox(x: number, y: number, z: number, radius: number, box: Float64Array, offset: number): boolean {
    const dx = x - box[offset + BOX_CENTRE_X], dy = y - box[offset + BOX_CENTRE_Y], dz = z - box[offset + BOX_CENTRE_Z];
    const u = dot(box, offset + BOX_AXIS_0, dx, dy, dz), v = dot(box, offset + BOX_AXIS_1, dx, dy, dz), w = dot(box, offset + BOX_AXIS_2, dx, dy, dz);
    const gapU = u - clamped(u, box[offset + BOX_HALF_0]);
    const gapV = v - clamped(v, box[offset + BOX_HALF_1]);
    const gapW = w - clamped(w, box[offset + BOX_HALF_2]);
    return gapU * gapU + gapV * gapV + gapW * gapW <= radius * radius;
}

export function boxOverlapsBox(a: Float64Array, aOffset: number, b: Float64Array, bOffset: number): boolean {
    const a0 = aOffset + BOX_AXIS_0, a1 = aOffset + BOX_AXIS_1, a2 = aOffset + BOX_AXIS_2;
    const b0 = bOffset + BOX_AXIS_0, b1 = bOffset + BOX_AXIS_1, b2 = bOffset + BOX_AXIS_2;
    const r00 = axesDot(a, a0, b, b0), r01 = axesDot(a, a0, b, b1), r02 = axesDot(a, a0, b, b2);
    const r10 = axesDot(a, a1, b, b0), r11 = axesDot(a, a1, b, b1), r12 = axesDot(a, a1, b, b2);
    const r20 = axesDot(a, a2, b, b0), r21 = axesDot(a, a2, b, b1), r22 = axesDot(a, a2, b, b2);
    const e = PARALLEL_EDGE_EPSILON;
    const q00 = Math.abs(r00) + e, q01 = Math.abs(r01) + e, q02 = Math.abs(r02) + e;
    const q10 = Math.abs(r10) + e, q11 = Math.abs(r11) + e, q12 = Math.abs(r12) + e;
    const q20 = Math.abs(r20) + e, q21 = Math.abs(r21) + e, q22 = Math.abs(r22) + e;
    const dx = b[bOffset + BOX_CENTRE_X] - a[aOffset + BOX_CENTRE_X];
    const dy = b[bOffset + BOX_CENTRE_Y] - a[aOffset + BOX_CENTRE_Y];
    const dz = b[bOffset + BOX_CENTRE_Z] - a[aOffset + BOX_CENTRE_Z];
    const t0 = dot(a, a0, dx, dy, dz), t1 = dot(a, a1, dx, dy, dz), t2 = dot(a, a2, dx, dy, dz);
    const ha0 = a[aOffset + BOX_HALF_0], ha1 = a[aOffset + BOX_HALF_1], ha2 = a[aOffset + BOX_HALF_2];
    const hb0 = b[bOffset + BOX_HALF_0], hb1 = b[bOffset + BOX_HALF_1], hb2 = b[bOffset + BOX_HALF_2];

    if (Math.abs(t0) > ha0 + hb0 * q00 + hb1 * q01 + hb2 * q02) return false;
    if (Math.abs(t1) > ha1 + hb0 * q10 + hb1 * q11 + hb2 * q12) return false;
    if (Math.abs(t2) > ha2 + hb0 * q20 + hb1 * q21 + hb2 * q22) return false;

    if (Math.abs(t0 * r00 + t1 * r10 + t2 * r20) > ha0 * q00 + ha1 * q10 + ha2 * q20 + hb0) return false;
    if (Math.abs(t0 * r01 + t1 * r11 + t2 * r21) > ha0 * q01 + ha1 * q11 + ha2 * q21 + hb1) return false;
    if (Math.abs(t0 * r02 + t1 * r12 + t2 * r22) > ha0 * q02 + ha1 * q12 + ha2 * q22 + hb2) return false;

    if (Math.abs(t2 * r10 - t1 * r20) > ha1 * q20 + ha2 * q10 + hb1 * q02 + hb2 * q01) return false;
    if (Math.abs(t2 * r11 - t1 * r21) > ha1 * q21 + ha2 * q11 + hb0 * q02 + hb2 * q00) return false;
    if (Math.abs(t2 * r12 - t1 * r22) > ha1 * q22 + ha2 * q12 + hb0 * q01 + hb1 * q00) return false;

    if (Math.abs(t0 * r20 - t2 * r00) > ha0 * q20 + ha2 * q00 + hb1 * q12 + hb2 * q11) return false;
    if (Math.abs(t0 * r21 - t2 * r01) > ha0 * q21 + ha2 * q01 + hb0 * q12 + hb2 * q10) return false;
    if (Math.abs(t0 * r22 - t2 * r02) > ha0 * q22 + ha2 * q02 + hb0 * q11 + hb1 * q10) return false;

    if (Math.abs(t1 * r00 - t0 * r10) > ha0 * q10 + ha1 * q00 + hb1 * q22 + hb2 * q21) return false;
    if (Math.abs(t1 * r01 - t0 * r11) > ha0 * q11 + ha1 * q01 + hb0 * q22 + hb2 * q20) return false;
    return Math.abs(t1 * r02 - t0 * r12) <= ha0 * q12 + ha1 * q02 + hb0 * q21 + hb1 * q20;
}
