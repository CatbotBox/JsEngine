import {CHANNEL_MAX, GREEN_SHIFT, RED_SHIFT} from "@jsengine/engine/rendering";
import type {RandomSource} from "@jsengine/engine/math";

function packRgb(r: number, g: number, b: number): number {
    return (r << RED_SHIFT) | (g << GREEN_SHIFT) | b;
}

function randomChannel(random: RandomSource): number {
    return Math.round(random.next() * CHANNEL_MAX);
}

export function randomRgb(random: RandomSource): number {
    const r = randomChannel(random);
    const g = randomChannel(random);
    const b = randomChannel(random);
    return packRgb(r, g, b);
}
