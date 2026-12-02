import {asFloat32Array} from "../math/types/vec";
import type {ReadonlyVec4} from "../math/types/vec";

const X = 0;
const Y = 1;
const Z = 2;
const W = 3;
const START = 0;
const END = 1;
const OPPOSITE_HEMISPHERE_DOT = 0;
const NEAR_PARALLEL_DOT = 0.9995;

function copyQuaternionAt(out: Float32Array, offset: number, quaternion: Float32Array): void {
    out[offset + X] = quaternion[X];
    out[offset + Y] = quaternion[Y];
    out[offset + Z] = quaternion[Z];
    out[offset + W] = quaternion[W];
}

export function slerpQuaternionAt(out: Float32Array, offset: number, from: ReadonlyVec4, to: ReadonlyVec4, t: number): void {
    const a = asFloat32Array(from), b = asFloat32Array(to);
    if (t === START) {
        copyQuaternionAt(out, offset, a);
        return;
    }
    if (t === END) {
        copyQuaternionAt(out, offset, b);
        return;
    }
    let bx = b[X], by = b[Y], bz = b[Z], bw = b[W];
    let dot = a[X] * bx + a[Y] * by + a[Z] * bz + a[W] * bw;
    if (dot < OPPOSITE_HEMISPHERE_DOT) {
        bx = -bx;
        by = -by;
        bz = -bz;
        bw = -bw;
        dot = -dot;
    }
    let fromWeight = END - t, toWeight = t;
    if (dot <= NEAR_PARALLEL_DOT) {
        const angle = Math.acos(dot), sinAngle = Math.sin(angle);
        fromWeight = Math.sin((END - t) * angle) / sinAngle;
        toWeight = Math.sin(t * angle) / sinAngle;
    }
    const x = fromWeight * a[X] + toWeight * bx, y = fromWeight * a[Y] + toWeight * by;
    const z = fromWeight * a[Z] + toWeight * bz, w = fromWeight * a[W] + toWeight * bw;
    const length = Math.sqrt(x * x + y * y + z * z + w * w);
    out[offset + X] = x / length;
    out[offset + Y] = y / length;
    out[offset + Z] = z / length;
    out[offset + W] = w / length;
}
