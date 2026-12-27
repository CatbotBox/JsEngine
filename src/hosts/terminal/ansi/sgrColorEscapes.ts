import type {Color} from "../../../engine/rendering/color";
import {TextColor} from "../../../engine/rendering/textColor";
import {RED_SHIFT, GREEN_SHIFT, CHANNEL_MASK} from "../../../engine/rendering/packedRgb";

const MAX_CACHED_ESCAPES = 8192;
const STANDARD_PALETTE_COLORS = 8;
const BRIGHT_PALETTE_END = 16;

interface SgrColorCodes {
    readonly standard: number;
    readonly bright: number;
    readonly extended: number;
    readonly reset: number;
}

export const FOREGROUND_SGR: SgrColorCodes = {standard: 30, bright: 90, extended: 38, reset: 39};
export const BACKGROUND_SGR: SgrColorCodes = {standard: 40, bright: 100, extended: 48, reset: 49};
const EXTENDED_PALETTE_MODE = 5;
const EXTENDED_RGB_MODE = 2;

export function rgbChannels(rgb: Color): string {
    return `${(rgb >> RED_SHIFT) & CHANNEL_MASK};${(rgb >> GREEN_SHIFT) & CHANNEL_MASK};${rgb & CHANNEL_MASK}`;
}

export function textColorEscape(color: TextColor, codes: SgrColorCodes): string {
    if (TextColor.isPalette(color)) {
        const index = TextColor.paletteIndexOf(color);
        if (index < STANDARD_PALETTE_COLORS) return `\x1b[${codes.standard + index}m`;
        if (index < BRIGHT_PALETTE_END) return `\x1b[${codes.bright + index - STANDARD_PALETTE_COLORS}m`;
        return `\x1b[${codes.extended};${EXTENDED_PALETTE_MODE};${index}m`;
    }
    if (TextColor.isRgb(color)) return `\x1b[${codes.extended};${EXTENDED_RGB_MODE};${rgbChannels(TextColor.rgbOf(color))}m`;
    return `\x1b[${codes.reset}m`;
}

// A default colour adds no escape, so a style with no colours emits only its glyph.
export function backgroundStyleEscape(color: TextColor, codes: SgrColorCodes): string {
    return TextColor.isDefault(color) ? "" : textColorEscape(color, codes);
}

export class EscapeCache {
    private readonly escapes = new Map<number, string>();

    public constructor(private readonly build: (color: number) => string) {
    }

    public get(color: number): string {
        let escape = this.escapes.get(color);
        if (escape === undefined) {
            if (this.escapes.size > MAX_CACHED_ESCAPES) this.escapes.clear();
            escape = this.build(color);
            this.escapes.set(color, escape);
        }
        return escape;
    }
}
