import type {Color} from "@jsengine/engine/rendering";

const CHANNELS = [{shift: 16, weight: 0.2126}, {shift: 8, weight: 0.7152}, {shift: 0, weight: 0.0722}];
const CHANNEL_MASK = 0xff;
const SRGB_LINEAR_LIMIT = 0.04045;
const SRGB_LINEAR_SLOPE = 12.92;
const SRGB_OFFSET = 0.055;
const SRGB_EXPONENT = 2.4;
const CONTRAST_FLARE = 0.05;

function luminance(rgb: Color): number {
    return CHANNELS.reduce((sum, {shift, weight}) => {
        const level = (rgb >> shift & CHANNEL_MASK) / CHANNEL_MASK;
        return sum + weight * (level <= SRGB_LINEAR_LIMIT ? level / SRGB_LINEAR_SLOPE : ((level + SRGB_OFFSET) / (1 + SRGB_OFFSET)) ** SRGB_EXPONENT);
    }, 0);
}

export function contrastOf(first: Color, second: Color): number {
    const [darker, lighter] = [luminance(first), luminance(second)].sort((a, b) => a - b);
    return (lighter + CONTRAST_FLARE) / (darker + CONTRAST_FLARE);
}
