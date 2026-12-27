import type {Color} from "./color";
import {PACKED_RGB_MASK} from "./packedRgb";

export type HexColorText = `#${string}`;

export const HEX_COLOR_PREFIX = "#";
const HEX_COLOR_DIGITS = 6;
const HEX_RADIX = 16;

const CODE_ZERO = 0x30;
const CODE_NINE = 0x39;
const CODE_LOWER_A = 0x61;
const CODE_LOWER_F = 0x66;
const CODE_A = 0x41;
const CODE_F = 0x46;

export const HEX_COLOR_EXPECTATION = `a "#rrggbb" colour`;

function isHexDigit(code: number): boolean {
    return (code >= CODE_ZERO && code <= CODE_NINE)
        || (code >= CODE_LOWER_A && code <= CODE_LOWER_F)
        || (code >= CODE_A && code <= CODE_F);
}

export function hexColorText(color: Color): HexColorText {
    return `${HEX_COLOR_PREFIX}${(color & PACKED_RGB_MASK).toString(HEX_RADIX).padStart(HEX_COLOR_DIGITS, "0")}`;
}

export function rgbOfHexColorText(json: unknown): Color | undefined {
    if (typeof json !== "string" || json.length !== HEX_COLOR_PREFIX.length + HEX_COLOR_DIGITS || !json.startsWith(HEX_COLOR_PREFIX)) return undefined;
    for (let i = HEX_COLOR_PREFIX.length; i < json.length; i++) {
        if (!isHexDigit(json.charCodeAt(i))) return undefined;
    }
    return Number.parseInt(json.slice(HEX_COLOR_PREFIX.length), HEX_RADIX) as Color;
}
