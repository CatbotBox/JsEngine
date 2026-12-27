import {CHANNEL_MASK, Color, GREEN_SHIFT, RED_SHIFT} from "../../../src/engine/rendering";
import type {HexColorText} from "../../../src/engine/rendering";

export type Ramp = readonly [light: Color, base: Color, dark: Color];

export interface Ink {
    readonly ramp: Ramp;
    readonly shaded: boolean;
    readonly alpha: number;
}

export type Palette = Readonly<Record<string, Ink>>;

const BLUE_SHIFT = 0;
export const OPAQUE = 255;
export const OUTLINE_RGB = Color.hex("#20141a");

export function shaded(light: HexColorText, base: HexColorText, dark: HexColorText): Ink {
    return {ramp: [Color.hex(light), Color.hex(base), Color.hex(dark)], shaded: true, alpha: OPAQUE};
}

export function flat(color: HexColorText, alpha = OPAQUE): Ink {
    return flatRgb(Color.hex(color), alpha);
}

export function flatRgb(rgb: Color, alpha = OPAQUE): Ink {
    return {ramp: [rgb, rgb, rgb], shaded: false, alpha};
}

export function mixedRgb(from: Color, to: Color, share: number): Color {
    const channel = (shift: number): number => Math.round((from >> shift & CHANNEL_MASK) * (1 - share) + (to >> shift & CHANNEL_MASK) * share);
    return Color.rgb(channel(RED_SHIFT), channel(GREEN_SHIFT), channel(BLUE_SHIFT));
}

export function inShade(ink: Ink, share: number): Ink {
    const [light, base, dark] = ink.ramp, darker = (rgb: Color): Color => mixedRgb(rgb, OUTLINE_RGB, share);
    return {...ink, ramp: [darker(light), darker(base), darker(dark)]};
}
