import {Color} from "./color";
import {hexColorText} from "./hexColor";
import type {HexColorText} from "./hexColor";
import {CHANNEL_MASK, PACKED_RGB_MASK} from "./packedRgb";

declare const TextColorTag: unique symbol;

export type TextColor = number & {readonly [TextColorTag]: true};

// Packed as tag << 24 | payload: tag 0 = default (whole value 0), 1 = palette (payload = index 0-255), 2 = rgb (payload = 0xRRGGBB).
const TAG_SHIFT = 24;
const TAG_DEFAULT = 0;
const TAG_PALETTE = 1;
const TAG_RGB = 2;
const PALETTE_SIZE = 256;

const PALETTE_BASE = TAG_PALETTE << TAG_SHIFT;
const RGB_BASE = TAG_RGB << TAG_SHIFT;

function tagOf(color: TextColor): number {
    return color >>> TAG_SHIFT;
}

function palette(index: number): TextColor {
    if (!Number.isInteger(index) || index < 0 || index >= PALETTE_SIZE) {
        throw new RangeError(`TextColor.palette: index must be a whole number in [0, ${PALETTE_SIZE - 1}], got ${index}`);
    }
    return (PALETTE_BASE + index) as TextColor;
}

function packedRgb(color: Color): TextColor {
    return (RGB_BASE + (color & PACKED_RGB_MASK)) as TextColor;
}

function rgb(red: number, green: number, blue: number): TextColor {
    return packedRgb(Color.rgb(red, green, blue));
}

function hex(text: HexColorText): TextColor {
    return packedRgb(Color.hex(text));
}

function isDefault(color: TextColor): boolean {
    return tagOf(color) === TAG_DEFAULT;
}

function isPalette(color: TextColor): boolean {
    return tagOf(color) === TAG_PALETTE;
}

function isRgb(color: TextColor): boolean {
    return tagOf(color) === TAG_RGB;
}

function paletteIndexOf(color: TextColor): number {
    if (!isPalette(color)) throw new TypeError(`TextColor.paletteIndexOf: ${describe(color)} is not a palette colour`);
    return color & CHANNEL_MASK;
}

function rgbOf(color: TextColor): Color {
    if (!isRgb(color)) throw new TypeError(`TextColor.rgbOf: ${describe(color)} is not an RGB colour`);
    return Color.packedRgb(color);
}

function isTextColor(value: unknown): value is TextColor {
    if (typeof value !== "number" || !Number.isInteger(value)) return false;
    if (value === TAG_DEFAULT) return true;
    if (value >= PALETTE_BASE && value < PALETTE_BASE + PALETTE_SIZE) return true;
    return value >= RGB_BASE && value <= RGB_BASE + PACKED_RGB_MASK;
}

function describe(color: TextColor): string {
    if (isDefault(color)) return "the default colour";
    if (isPalette(color)) return `palette colour ${color & CHANNEL_MASK}`;
    if (isRgb(color)) return `RGB colour ${hexColorText(Color.packedRgb(color))}`;
    return `the invalid colour ${color}`;
}

export const TextColor = {
    DEFAULT: TAG_DEFAULT as TextColor,
    BLACK: palette(0),
    RED: palette(1),
    GREEN: palette(2),
    YELLOW: palette(3),
    BLUE: palette(4),
    MAGENTA: palette(5),
    CYAN: palette(6),
    WHITE: palette(7),
    BRIGHT_BLACK: palette(8),
    BRIGHT_RED: palette(9),
    BRIGHT_GREEN: palette(10),
    BRIGHT_YELLOW: palette(11),
    BRIGHT_BLUE: palette(12),
    BRIGHT_MAGENTA: palette(13),
    BRIGHT_CYAN: palette(14),
    BRIGHT_WHITE: palette(15),
    palette,
    rgb,
    hex,
    packedRgb,
    isDefault,
    isPalette,
    isRgb,
    paletteIndexOf,
    rgbOf,
    isTextColor,
    describe,
} as const;
