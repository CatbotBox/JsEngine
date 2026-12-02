import {CHANNEL_MASK, CHANNEL_MAX, GREEN_SHIFT, PACKED_RGB_MASK, RED_SHIFT} from "../../rendering/packedRgb";
import {hexColorOf} from "../../scene/fieldValueCodec";
import type {Rgb} from "../../scene/fieldTypeAliases";

export const LOWEST_FRACTION = 0;
export const HIGHEST_FRACTION = 1;

const HUE_SECTORS = 6;
const GREEN_SECTOR_OFFSET = 2;
const BLUE_SECTOR_OFFSET = 4;
const HEX_PREFIX = "#";
const HEX_RADIX = 16;
const FULL_HEX_DIGITS = 6;
const SHORT_HEX_DIGITS = 3;
const HEX_DIGITS_PATTERN = /^[0-9a-f]+$/i;
const RED_LUMA_WEIGHT = 0.299;
const GREEN_LUMA_WEIGHT = 0.587;
const BLUE_LUMA_WEIGHT = 0.114;

const RED_PHASE_SECTORS = 5;
const GREEN_PHASE_SECTORS = 3;
const BLUE_PHASE_SECTORS = 1;
const RAMP_END_SECTORS = 4;
const FULL_RAMP = 1;
const NO_RAMP = 0;

export class UiHsvColor {
    public hue = LOWEST_FRACTION;
    public saturation = LOWEST_FRACTION;
    public brightness = LOWEST_FRACTION;
}

export function clampedFraction(value: number): number {
    if (!(value > LOWEST_FRACTION)) return LOWEST_FRACTION;
    return value < HIGHEST_FRACTION ? value : HIGHEST_FRACTION;
}

function wrappedHue(hue: number): number {
    if (!Number.isFinite(hue)) return LOWEST_FRACTION;
    return hue - Math.floor(hue);
}

function channelByte(level: number): number {
    return Math.round(level * CHANNEL_MAX);
}

function channelLevel(phaseSectors: number, hueSectors: number, saturation: number, brightness: number): number {
    const sectors = (phaseSectors + hueSectors) % HUE_SECTORS;
    return brightness - brightness * saturation * Math.max(NO_RAMP, Math.min(sectors, RAMP_END_SECTORS - sectors, FULL_RAMP));
}

export function rgbOfHsv(hue: number, saturation: number, brightness: number): Rgb {
    const hueSectors = wrappedHue(hue) * HUE_SECTORS;
    const s = clampedFraction(saturation), v = clampedFraction(brightness);
    const red = channelByte(channelLevel(RED_PHASE_SECTORS, hueSectors, s, v));
    const green = channelByte(channelLevel(GREEN_PHASE_SECTORS, hueSectors, s, v));
    const blue = channelByte(channelLevel(BLUE_PHASE_SECTORS, hueSectors, s, v));
    return (red << RED_SHIFT) | (green << GREEN_SHIFT) | blue;
}

function hueOfChannels(red: number, green: number, blue: number, highest: number, chroma: number): number {
    let sectors: number;
    if (highest === red) sectors = (green - blue) / chroma;
    else if (highest === green) sectors = (blue - red) / chroma + GREEN_SECTOR_OFFSET;
    else sectors = (red - green) / chroma + BLUE_SECTOR_OFFSET;
    return wrappedHue(sectors / HUE_SECTORS);
}

export function hsvOfRgbInto(out: UiHsvColor, rgb: Rgb, fallbackHue: number, fallbackSaturation: number): UiHsvColor {
    const red = ((rgb >> RED_SHIFT) & CHANNEL_MASK) / CHANNEL_MAX;
    const green = ((rgb >> GREEN_SHIFT) & CHANNEL_MASK) / CHANNEL_MAX;
    const blue = (rgb & CHANNEL_MASK) / CHANNEL_MAX;
    const highest = Math.max(red, green, blue);
    const chroma = highest - Math.min(red, green, blue);
    out.brightness = highest;
    if (highest === LOWEST_FRACTION) {
        out.hue = fallbackHue;
        out.saturation = fallbackSaturation;
        return out;
    }
    out.saturation = chroma / highest;
    out.hue = chroma === LOWEST_FRACTION ? fallbackHue : hueOfChannels(red, green, blue, highest, chroma);
    return out;
}

export function colorLuma(rgb: Rgb): number {
    const red = (rgb >> RED_SHIFT) & CHANNEL_MASK, green = (rgb >> GREEN_SHIFT) & CHANNEL_MASK, blue = rgb & CHANNEL_MASK;
    return (RED_LUMA_WEIGHT * red + GREEN_LUMA_WEIGHT * green + BLUE_LUMA_WEIGHT * blue) / CHANNEL_MAX;
}

export function hexColorText(rgb: Rgb): string {
    return hexColorOf(rgb & PACKED_RGB_MASK);
}

function doubledDigits(digits: string): string {
    let doubled = "";
    for (const digit of digits) doubled += digit + digit;
    return doubled;
}

export function parsedHexColor(text: string): Rgb | undefined {
    const trimmed = text.trim();
    const hashed = trimmed.startsWith(HEX_PREFIX);
    const digits = hashed ? trimmed.slice(HEX_PREFIX.length) : trimmed;
    if (!HEX_DIGITS_PATTERN.test(digits)) return undefined;
    if (digits.length === FULL_HEX_DIGITS) return Number.parseInt(digits, HEX_RADIX);
    if (hashed && digits.length === SHORT_HEX_DIGITS) return Number.parseInt(doubledDigits(digits), HEX_RADIX);
    return undefined;
}
