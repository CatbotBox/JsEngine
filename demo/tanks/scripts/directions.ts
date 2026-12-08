import {FULL_TURN_RAD} from "@jsengine/engine/math";

export const DIRECTIONS = 16;

const RAD_PER_DIRECTION = FULL_TURN_RAD / DIRECTIONS;
const DIRECTION_XS = Array.from({length: DIRECTIONS}, (_, direction) => Math.cos(direction * RAD_PER_DIRECTION));
const DIRECTION_YS = Array.from({length: DIRECTIONS}, (_, direction) => Math.sin(direction * RAD_PER_DIRECTION));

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
