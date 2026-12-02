import {CHANNEL_MASK, CHANNEL_MAX, GREEN_SHIFT, RED_SHIFT} from "../rendering/packedRgb";

const BLUE_SHIFT = 0;
const START = 0;
const END = 1;
const NO_CHANNEL = 0;

function channelOf(rgb: number, shift: number): number {
    return (rgb >> shift) & CHANNEL_MASK;
}

function lerpChannel(from: number, to: number, shift: number, t: number): number {
    const start = channelOf(from, shift);
    const value = Math.round(start + (channelOf(to, shift) - start) * t);
    return Math.min(CHANNEL_MAX, Math.max(NO_CHANNEL, value));
}

export function lerpPackedRgb(from: number, to: number, t: number): number {
    if (t === END) return to;
    if (t === START) return from;
    return (lerpChannel(from, to, RED_SHIFT, t) << RED_SHIFT) | (lerpChannel(from, to, GREEN_SHIFT, t) << GREEN_SHIFT) | lerpChannel(from, to, BLUE_SHIFT, t);
}
