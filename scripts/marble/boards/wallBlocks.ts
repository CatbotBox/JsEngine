import {rise} from "./layers";
import {mix} from "./noise";

export const TOP_WIDTH_PER_LENGTH = 0.1;
export const SIDE_HEIGHT_PER_LENGTH = 0.2;
const FOOT_SHADE = 0.52;
const FOOT_RANGE = [0, 0.6] as const;

export interface Block {
    readonly index: number;
    readonly x: number;
    readonly edge: number;
}

export function blockAt(u: number, count: number, shift: number): Block {
    const moved = u * count + shift, index = Math.floor(moved), x = moved - index;
    return {index: ((index % count) + count) % count, x, edge: Math.min(x, 1 - x) / count};
}

export function footShade(v: number): number {
    return mix(FOOT_SHADE, 1, rise(FOOT_RANGE, v));
}
