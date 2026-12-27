import {Color} from "./color";
import type {HexColorText} from "./hexColor";
import {TextColor} from "./textColor";

export const DEFAULT_TEXT_FOREGROUND_RGB = Color.hex("#e5e5e5");
export const DEFAULT_TEXT_BACKGROUND_RGB = Color.BLACK;

const STANDARD_COLORS: readonly HexColorText[] = [
    "#000000", "#cd0000", "#00cd00", "#cdcd00", "#0000ee", "#cd00cd", "#00cdcd", "#e5e5e5",
    "#7f7f7f", "#ff0000", "#00ff00", "#ffff00", "#5c5cff", "#ff00ff", "#00ffff", "#ffffff",
];
const COLOR_CUBE_FIRST_INDEX = 16;
const COLOR_CUBE_LEVELS: readonly number[] = [0x00, 0x5F, 0x87, 0xAF, 0xD7, 0xFF];
const COLOR_CUBE_SIDE = COLOR_CUBE_LEVELS.length;
const GREY_RAMP_FIRST_INDEX = 232;
const GREY_RAMP_FIRST_LEVEL = 0x08;
const GREY_RAMP_LEVEL_STEP = 10;
const PALETTE_SIZE = 256;

function buildPalette(): Color[] {
    const palette = new Array<Color>(PALETTE_SIZE);
    for (let index = 0; index < STANDARD_COLORS.length; index++) palette[index] = Color.hex(STANDARD_COLORS[index]);
    for (let red = 0; red < COLOR_CUBE_SIDE; red++) {
        for (let green = 0; green < COLOR_CUBE_SIDE; green++) {
            for (let blue = 0; blue < COLOR_CUBE_SIDE; blue++) {
                const index = COLOR_CUBE_FIRST_INDEX + (red * COLOR_CUBE_SIDE + green) * COLOR_CUBE_SIDE + blue;
                palette[index] = Color.rgb(COLOR_CUBE_LEVELS[red], COLOR_CUBE_LEVELS[green], COLOR_CUBE_LEVELS[blue]);
            }
        }
    }
    for (let index = GREY_RAMP_FIRST_INDEX; index < PALETTE_SIZE; index++) {
        const level = GREY_RAMP_FIRST_LEVEL + (index - GREY_RAMP_FIRST_INDEX) * GREY_RAMP_LEVEL_STEP;
        palette[index] = Color.rgb(level, level, level);
    }
    return palette;
}

export const TEXT_COLOR_PALETTE_RGB: readonly Color[] = Object.freeze(buildPalette());

export function paletteRgb(index: number): Color {
    return TEXT_COLOR_PALETTE_RGB[index];
}

export function resolveTextColorRgb(color: TextColor, defaultRgb: Color): Color {
    if (TextColor.isRgb(color)) return TextColor.rgbOf(color);
    if (TextColor.isPalette(color)) return TEXT_COLOR_PALETTE_RGB[TextColor.paletteIndexOf(color)];
    return defaultRgb;
}
