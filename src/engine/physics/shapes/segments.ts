import {AXIS_X, AXIS_Y, AXIS_Z, BOX_CENTRE_X, BOX_CENTRE_Y, BOX_CENTRE_Z} from "./box";
import {CAPSULE_AXIS, CAPSULE_HALF} from "./capsule";

export const OWN_PARAMETER = 0, OTHER_PARAMETER = 1;
export const PARAMETER_PAIR = 2;

const PARALLEL_SINE_SQUARED = 1e-12;
const MIDDLE = 0;

function clamped(value: number, half: number): number {
    return value < -half ? -half : value > half ? half : value;
}

export function closestParameterToPoint(capsules: Float64Array, offset: number, x: number, y: number, z: number): number {
    const axis = offset + CAPSULE_AXIS;
    const along = (x - capsules[offset + BOX_CENTRE_X]) * capsules[axis + AXIS_X] + (y - capsules[offset + BOX_CENTRE_Y]) * capsules[axis + AXIS_Y]
        + (z - capsules[offset + BOX_CENTRE_Z]) * capsules[axis + AXIS_Z];
    return clamped(along, capsules[offset + CAPSULE_HALF]);
}

export function writeClosestSegmentParameters(ax: number, ay: number, az: number, ux: number, uy: number, uz: number, halfA: number,
                                              bx: number, by: number, bz: number, vx: number, vy: number, vz: number, halfB: number, out: Float64Array): void {
    const dx = ax - bx, dy = ay - by, dz = az - bz;
    const cosine = ux * vx + uy * vy + uz * vz;
    const alongA = ux * dx + uy * dy + uz * dz, alongB = vx * dx + vy * dy + vz * dz;
    const denominator = 1 - cosine * cosine;
    let s = denominator > PARALLEL_SINE_SQUARED ? clamped((cosine * alongB - alongA) / denominator, halfA) : MIDDLE;
    let t = cosine * s + alongB;
    if (t < -halfB || t > halfB) {
        t = clamped(t, halfB);
        s = clamped(cosine * t - alongA, halfA);
    }
    out[OWN_PARAMETER] = s;
    out[OTHER_PARAMETER] = t;
}

export function writeClosestCapsuleParameters(a: Float64Array, oa: number, b: Float64Array, ob: number, out: Float64Array): void {
    const ua = oa + CAPSULE_AXIS, ub = ob + CAPSULE_AXIS;
    writeClosestSegmentParameters(a[oa + BOX_CENTRE_X], a[oa + BOX_CENTRE_Y], a[oa + BOX_CENTRE_Z], a[ua + AXIS_X], a[ua + AXIS_Y], a[ua + AXIS_Z], a[oa + CAPSULE_HALF],
        b[ob + BOX_CENTRE_X], b[ob + BOX_CENTRE_Y], b[ob + BOX_CENTRE_Z], b[ub + AXIS_X], b[ub + AXIS_Y], b[ub + AXIS_Z], b[ob + CAPSULE_HALF], out);
}
