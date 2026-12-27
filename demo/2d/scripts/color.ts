import {CHANNEL_MAX, Color} from "@jsengine/engine/rendering";
import type {RandomSource} from "@jsengine/engine/math";

function randomChannel(random: RandomSource): number {
    return Math.round(random.next() * CHANNEL_MAX);
}

export function randomRgb(random: RandomSource): Color {
    const r = randomChannel(random);
    const g = randomChannel(random);
    const b = randomChannel(random);
    return Color.rgb(r, g, b);
}
