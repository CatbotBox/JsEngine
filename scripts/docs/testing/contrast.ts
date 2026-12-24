const CHANNEL_POSITIONS = [0, 2, 4];
const CHANNEL_DIGITS = 2;
const HEX_BASE = 16;
const FULL_CHANNEL = 255;
const SRGB_LINEAR_LIMIT = 0.04045;
const SRGB_LINEAR_SLOPE = 12.92;
const SRGB_OFFSET = 0.055;
const SRGB_EXPONENT = 2.4;
const LUMINANCE_WEIGHTS = [0.2126, 0.7152, 0.0722];
const CONTRAST_FLARE = 0.05;

export const LEAST_CONTRAST = 4.5;

function luminance(hex: string): number {
    return CHANNEL_POSITIONS.map(at => {
        const channel = parseInt(hex.slice(at, at + CHANNEL_DIGITS), HEX_BASE) / FULL_CHANNEL;
        return channel <= SRGB_LINEAR_LIMIT ? channel / SRGB_LINEAR_SLOPE : ((channel + SRGB_OFFSET) / (1 + SRGB_OFFSET)) ** SRGB_EXPONENT;
    }).reduce((sum, channel, index) => sum + channel * LUMINANCE_WEIGHTS[index], 0);
}

export function contrast(first: string, second: string): number {
    const [darker, lighter] = [luminance(first), luminance(second)].sort((a, b) => a - b);
    return (lighter + CONTRAST_FLARE) / (darker + CONTRAST_FLARE);
}
