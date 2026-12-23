import {ReadonlyVec3, ReadonlyVec4, Vec} from "../math/types/vec";

const DECOMPOSITION_TOLERANCE = 1e-5;

export function nearlyEqual(a: ReadonlyVec4 | ReadonlyVec3, b: ReadonlyVec4 | ReadonlyVec3): boolean {
    const left = Vec.toArray(a), right = Vec.toArray(b);
    return left.length === right.length && left.every((value, index) => Math.abs(value - right[index]) <= DECOMPOSITION_TOLERANCE);
}
