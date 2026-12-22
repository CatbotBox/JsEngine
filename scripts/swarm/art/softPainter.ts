import {channelsOf, OPAQUE, PIXELS_PER_UNIT, RGBA_BYTES} from "./painter";
import type {Picture} from "./painter";

export interface Glow {
    readonly rgb: number;
    readonly alpha: number;
}

export interface RampStop {
    readonly at: number;
    readonly rgb: number;
}

export const NOTHING: Glow = {rgb: 0, alpha: 0};
const ALPHA_STEPS = 12;
const DARK_COLOR_STEP = 3;
const BRIGHT_COLOR_STEP = 12;
const BRIGHT_CHANNEL = 96;
const TEXEL_CENTRE = 0.5;
const HALF = 0.5;

export function mixedRgb(from: number, to: number, amount: number): number {
    const a = channelsOf(from), b = channelsOf(to);
    const channel = (i: 0 | 1 | 2): number => Math.round(a[i] + (b[i] - a[i]) * Math.min(1, Math.max(0, amount)));
    return channel(0) << 16 | channel(1) << 8 | channel(2);
}

export function rampRgb(stops: readonly RampStop[], value: number): number {
    const next = stops.findIndex(stop => stop.at >= value);
    if (next < 0) return stops[stops.length - 1].rgb;
    if (next === 0) return stops[0].rgb;
    const from = stops[next - 1], to = stops[next];
    return mixedRgb(from.rgb, to.rgb, (value - from.at) / (to.at - from.at));
}

function steppedChannel(channel: number): number {
    const step = channel < BRIGHT_CHANNEL ? DARK_COLOR_STEP : BRIGHT_COLOR_STEP;
    return Math.min(OPAQUE, Math.round(channel / step) * step);
}

export function falloff(distance: number, reach: number): number {
    const left = Math.max(0, 1 - distance / reach);
    return left * left;
}

export function over(top: Glow, below: Glow): Glow {
    const alpha = top.alpha + below.alpha * (1 - top.alpha);
    return alpha <= 0 ? NOTHING : {rgb: mixedRgb(below.rgb, top.rgb, top.alpha / alpha), alpha};
}

export function paintSoft(widthUnits: number, heightUnits: number, headingRad: number, glowAt: (x: number, y: number) => Glow, pixelsPerUnit: number = PIXELS_PER_UNIT): Picture {
    const widthPx = Math.round(widthUnits * pixelsPerUnit), heightPx = Math.round(heightUnits * pixelsPerUnit);
    const rgba = new Uint8Array(widthPx * heightPx * RGBA_BYTES), cos = Math.cos(headingRad), sin = Math.sin(headingRad);
    for (let py = 0; py < heightPx; py++) for (let px = 0; px < widthPx; px++) {
        const x = (px + TEXEL_CENTRE) / pixelsPerUnit - widthUnits * HALF, y = (py + TEXEL_CENTRE) / pixelsPerUnit - heightUnits * HALF;
        const glow = glowAt(x * cos + y * sin, y * cos - x * sin), alpha = Math.round(Math.min(1, glow.alpha) * ALPHA_STEPS) / ALPHA_STEPS;
        if (alpha > 0) rgba.set([...channelsOf(glow.rgb).map(steppedChannel), Math.round(alpha * OPAQUE)], (py * widthPx + px) * RGBA_BYTES);
    }
    return {widthPx, heightPx, rgba};
}
