import {FULL_TURN_RAD, Vec} from "@jsengine/engine/math";
import type {ReadonlyVec3} from "@jsengine/engine/math";

export const DIRECTIONS = 16;

export const RAD_PER_DIRECTION = FULL_TURN_RAD / DIRECTIONS;
const HALF_TURN_DIRECTIONS = DIRECTIONS / 2;
const DIRECTION_XS = Array.from({length: DIRECTIONS}, (_, direction) => Math.cos(direction * RAD_PER_DIRECTION));
const DIRECTION_YS = Array.from({length: DIRECTIONS}, (_, direction) => Math.sin(direction * RAD_PER_DIRECTION));
const DIRECTION_VECTORS: readonly ReadonlyVec3[] = DIRECTION_XS.map((x, direction) => Vec.alloc3(x, DIRECTION_YS[direction]));

export function wrappedHeading(heading: number): number {
    return ((heading % DIRECTIONS) + DIRECTIONS) % DIRECTIONS;
}

export function directionIndexOf(heading: number): number {
    return Math.round(wrappedHeading(heading)) % DIRECTIONS;
}

export function directionXOf(direction: number): number {
    return DIRECTION_XS[direction];
}

export function directionYOf(direction: number): number {
    return DIRECTION_YS[direction];
}

export function directionVectorOf(direction: number): ReadonlyVec3 {
    return DIRECTION_VECTORS[direction];
}

export function headingToward(dx: number, dy: number): number {
    return wrappedHeading(Math.atan2(dy, dx) / RAD_PER_DIRECTION);
}

export function signedHeadingOffset(fromHeading: number, toHeading: number): number {
    const offset = wrappedHeading(toHeading - fromHeading);
    return offset > HALF_TURN_DIRECTIONS ? offset - DIRECTIONS : offset;
}
