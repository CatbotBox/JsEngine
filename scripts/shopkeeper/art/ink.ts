export type Ramp = readonly [light: number, base: number, dark: number];

export interface Ink {
    readonly ramp: Ramp;
    readonly shaded: boolean;
    readonly alpha: number;
}

export type Palette = Readonly<Record<string, Ink>>;

export const OPAQUE = 255;
export const OUTLINE_RGB = 0x20141a;
const RED_SHIFT = 16;
const GREEN_SHIFT = 8;
const BYTE = 0xff;

export function shaded(light: number, base: number, dark: number): Ink {
    return {ramp: [light, base, dark], shaded: true, alpha: OPAQUE};
}

export function flat(rgb: number, alpha = OPAQUE): Ink {
    return {ramp: [rgb, rgb, rgb], shaded: false, alpha};
}

export function mixedRgb(from: number, to: number, share: number): number {
    const channel = (shift: number): number => Math.round((from >> shift & BYTE) * (1 - share) + (to >> shift & BYTE) * share) << shift;
    return channel(RED_SHIFT) | channel(GREEN_SHIFT) | channel(0);
}

export function inShade(ink: Ink, share: number): Ink {
    const [light, base, dark] = ink.ramp, darker = (rgb: number): number => mixedRgb(rgb, OUTLINE_RGB, share);
    return {...ink, ramp: [darker(light), darker(base), darker(dark)]};
}
