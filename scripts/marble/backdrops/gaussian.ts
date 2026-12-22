import {CHANNELS} from "./picture";

const REACH_DEVIATIONS = 3;

export function gaussianBlurred(pixels: Float32Array, width: number, height: number, deviation: number): Float32Array {
    const reach = Math.ceil(deviation * REACH_DEVIATIONS);
    const weights = Float32Array.from({length: 2 * reach + 1}, (_, index) => Math.exp(-((index - reach) ** 2) / (2 * deviation * deviation)));
    const total = weights.reduce((sum, weight) => sum + weight, 0);
    const kernel = weights.map(weight => weight / total);
    return blurredAlong(blurredAlong(pixels, width, height, kernel, reach, 1, 0), width, height, kernel, reach, 0, 1);
}

function blurredAlong(pixels: Float32Array, width: number, height: number, kernel: Float32Array, reach: number, stepX: number, stepY: number): Float32Array {
    const result = new Float32Array(pixels.length);
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const target = (y * width + x) * CHANNELS;
            for (let offset = -reach; offset <= reach; offset++) {
                const sourceX = Math.min(width - 1, Math.max(0, x + offset * stepX)), sourceY = Math.min(height - 1, Math.max(0, y + offset * stepY));
                const source = (sourceY * width + sourceX) * CHANNELS, weight = kernel[offset + reach];
                for (let channel = 0; channel < CHANNELS; channel++) result[target + channel] += pixels[source + channel] * weight;
            }
        }
    }
    return result;
}
