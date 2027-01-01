import {asFloat32Array} from "./types/vec";
import type {ReadonlyVec} from "./types/vec";

export function distanceBetween<N extends number>(a: ReadonlyVec<N>, b: ReadonlyVec<N>): number {
    const x = asFloat32Array(a), y = asFloat32Array(b);
    let squared = 0;
    for (let i = 0; i < x.length; i++) squared += (x[i] - y[i]) * (x[i] - y[i]);
    return Math.sqrt(squared);
}
