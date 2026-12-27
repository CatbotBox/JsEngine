import type {Color} from "../../engine/rendering/color";
import {CHANNEL_MASK, CHANNEL_MAX, GREEN_SHIFT, RED_SHIFT, clampToByte} from "../../engine/rendering/packedRgb";

// Pixels are 0xAABBGGRR as read through the little-endian Uint32 view, i.e. R, G, B, A in byte order.
export const PIXEL_RED_SHIFT = 0;
export const PIXEL_GREEN_SHIFT = 8;
export const PIXEL_BLUE_SHIFT = 16;
export const PIXEL_ALPHA_SHIFT = 24;
export const OPAQUE_ALPHA_BITS = CHANNEL_MAX << PIXEL_ALPHA_SHIFT;
export const PIXEL_RGB_BITS = 0x00FFFFFF;

export const OPAQUE_ALPHA = CHANNEL_MAX;
export const TRANSPARENT_ALPHA = 0;

export function pixelOfChannels(red: number, green: number, blue: number): number {
    return OPAQUE_ALPHA_BITS | (blue << PIXEL_BLUE_SHIFT) | (green << PIXEL_GREEN_SHIFT) | (red << PIXEL_RED_SHIFT);
}

export function pixelOfRgb(rgb: Color): number {
    return OPAQUE_ALPHA_BITS
        | ((rgb & CHANNEL_MASK) << PIXEL_BLUE_SHIFT)
        | (((rgb >> GREEN_SHIFT) & CHANNEL_MASK) << PIXEL_GREEN_SHIFT)
        | (((rgb >> RED_SHIFT) & CHANNEL_MASK) << PIXEL_RED_SHIFT);
}

export function rgbOfPixel(pixel: number): Color {
    return ((((pixel >> PIXEL_RED_SHIFT) & CHANNEL_MASK) << RED_SHIFT)
        | (((pixel >> PIXEL_GREEN_SHIFT) & CHANNEL_MASK) << GREEN_SHIFT)
        | ((pixel >> PIXEL_BLUE_SHIFT) & CHANNEL_MASK)) as Color;
}

export function mixRgb(from: Color, to: Color, toWeight: number): Color {
    const fromR = (from >> RED_SHIFT) & CHANNEL_MASK, fromG = (from >> GREEN_SHIFT) & CHANNEL_MASK, fromB = from & CHANNEL_MASK;
    const r = fromR + (((to >> RED_SHIFT) & CHANNEL_MASK) - fromR) * toWeight;
    const g = fromG + (((to >> GREEN_SHIFT) & CHANNEL_MASK) - fromG) * toWeight;
    const b = fromB + ((to & CHANNEL_MASK) - fromB) * toWeight;
    return ((clampToByte(r) << RED_SHIFT) | (clampToByte(g) << GREEN_SHIFT) | clampToByte(b)) as Color;
}
