const DISPLAY_GAMMA = 2.2;
const CHANNEL_MAX = 255;
const LUMA_RED = 0.2126;
const LUMA_GREEN = 0.7152;
const LUMA_BLUE = 0.0722;

export type Color = readonly [red: number, green: number, blue: number];

export const BLACK: Color = [0, 0, 0];

export function paint(hex: number): Color {
    return [linearOf(hex >> 16), linearOf((hex >> 8) & CHANNEL_MAX), linearOf(hex & CHANNEL_MAX)];
}

export function brighter(color: Color, factor: number): Color {
    return [color[0] * factor, color[1] * factor, color[2] * factor];
}

export function lumaOf(red: number, green: number, blue: number): number {
    return LUMA_RED * red + LUMA_GREEN * green + LUMA_BLUE * blue;
}

export function displayOf(linear: number): number {
    return Math.pow(Math.max(0, linear), 1 / DISPLAY_GAMMA);
}

function linearOf(channel: number): number {
    return Math.pow(channel / CHANNEL_MAX, DISPLAY_GAMMA);
}
