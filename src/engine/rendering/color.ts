import {rgbOfHexColorText, HEX_COLOR_EXPECTATION} from "./hexColor";
import type {HexColorText} from "./hexColor";
import {CHANNEL_MASK, GREEN_SHIFT, PACKED_RGB_MASK, RED_SHIFT} from "./packedRgb";

declare const ColorTag: unique symbol;

export type Color = number & {readonly [ColorTag]: true};

const PACKED_BLACK = 0;

function packedRgb(rgb: number): Color {
    return (rgb & PACKED_RGB_MASK) as Color;
}

function rgb(red: number, green: number, blue: number): Color {
    return (((red & CHANNEL_MASK) << RED_SHIFT) | ((green & CHANNEL_MASK) << GREEN_SHIFT) | (blue & CHANNEL_MASK)) as Color;
}

function hex(text: HexColorText): Color {
    const color = rgbOfHexColorText(text);
    if (color === undefined) throw new RangeError(`expected ${HEX_COLOR_EXPECTATION}, got ${JSON.stringify(text)}`);
    return color;
}

export const Color = {
    BLACK: packedRgb(PACKED_BLACK),
    WHITE: packedRgb(PACKED_RGB_MASK),
    hex,
    rgb,
    packedRgb,
} as const;
