import {RENDER_RATE_HZ} from "./renderRate";
import {WrapsAround} from "./dynamics";

const HALF_WIDTH_SAMPLES = 48;
const PASS_BAND_FRACTION = 0.94;
const SILENCE = 0;
const FULL = 1;
const HALF = 0.5;

function greatestCommonDivisor(a: number, b: number): number {
    return b === 0 ? a : greatestCommonDivisor(b, a % b);
}

function sinc(x: number): number {
    return x === 0 ? FULL : Math.sin(Math.PI * x) / (Math.PI * x);
}

function kernelAt(fraction: number, cutoff: number): Float64Array {
    const kernel = new Float64Array(2 * HALF_WIDTH_SAMPLES);
    let total = SILENCE;
    for (let tap = 0; tap < kernel.length; tap++) {
        const distance = tap - HALF_WIDTH_SAMPLES + FULL - fraction;
        const window = Math.abs(distance) >= HALF_WIDTH_SAMPLES ? SILENCE : HALF + HALF * Math.cos(Math.PI * distance / HALF_WIDTH_SAMPLES);
        kernel[tap] = window * sinc(cutoff * distance);
        total += kernel[tap];
    }
    return kernel.map(value => value / total);
}

export function resampled(samples: Float32Array, rateHz: number, wraps: WrapsAround): Float32Array {
    const divisor = greatestCommonDivisor(RENDER_RATE_HZ, rateHz), phases = rateHz / divisor, stride = RENDER_RATE_HZ / divisor, length = samples.length;
    const cutoff = PASS_BAND_FRACTION * Math.min(FULL, rateHz / RENDER_RATE_HZ);
    const kernels = Array.from({length: phases}, (_, phase) => kernelAt(phase / phases, cutoff));
    const output = new Float32Array(Math.round(length * phases / stride));
    for (let i = 0; i < output.length; i++) {
        const whole = Math.floor(i * stride / phases), kernel = kernels[i * stride % phases];
        let total = SILENCE;
        for (let tap = 0; tap < kernel.length; tap++) {
            const at = whole + tap - HALF_WIDTH_SAMPLES + FULL;
            if (at >= 0 && at < length) total += kernel[tap] * samples[at];
            else if (wraps === WrapsAround.Yes) total += kernel[tap] * samples[((at % length) + length) % length];
        }
        output[i] = total;
    }
    return output;
}
