import {RENDER_RATE_HZ, samplesIn} from "./renderRate";
import {StereoBuffer} from "./stereoBuffer";

const SHELF_HZ = 1681.974450955533;
const SHELF_DECIBELS = 3.999843853973347;
const SHELF_RESONANCE = 0.7071752369554196;
const SHELF_EXPONENT = 0.4996667741545416;
const LOW_CUT_HZ = 38.13547087602444;
const LOW_CUT_RESONANCE = 0.5003270373238773;
const DECIBELS_PER_AMPLITUDE_DECADE = 20;
const DECIBELS_PER_POWER_DECADE = 10;
const LOUDNESS_OFFSET = -0.691;
const BLOCK_SECONDS = 0.4;
const BLOCK_HOP_SECONDS = 0.1;
const ABSOLUTE_GATE_LUFS = -70;
const RELATIVE_GATE_LU = -10;
const UNIT = 1;
const DOUBLE = 2;
const SILENCE = 0;

export const SILENT_LUFS = -Infinity;

interface Biquad {
    readonly b0: number;
    readonly b1: number;
    readonly b2: number;
    readonly a1: number;
    readonly a2: number;
}

function shelfBiquad(): Biquad {
    const k = Math.tan(Math.PI * SHELF_HZ / RENDER_RATE_HZ), high = Math.pow(DECIBELS_PER_POWER_DECADE, SHELF_DECIBELS / DECIBELS_PER_AMPLITUDE_DECADE);
    const band = Math.pow(high, SHELF_EXPONENT), scale = UNIT + k / SHELF_RESONANCE + k * k;
    return {
        b0: (high + band * k / SHELF_RESONANCE + k * k) / scale,
        b1: DOUBLE * (k * k - high) / scale,
        b2: (high - band * k / SHELF_RESONANCE + k * k) / scale,
        a1: DOUBLE * (k * k - UNIT) / scale,
        a2: (UNIT - k / SHELF_RESONANCE + k * k) / scale,
    };
}

function lowCutBiquad(): Biquad {
    const k = Math.tan(Math.PI * LOW_CUT_HZ / RENDER_RATE_HZ), scale = UNIT + k / LOW_CUT_RESONANCE + k * k;
    return {b0: UNIT, b1: -DOUBLE, b2: UNIT, a1: DOUBLE * (k * k - UNIT) / scale, a2: (UNIT - k / LOW_CUT_RESONANCE + k * k) / scale};
}

function filtered(samples: Float32Array | Float64Array, {b0, b1, b2, a1, a2}: Biquad): Float64Array {
    const output = new Float64Array(samples.length);
    let x1 = SILENCE, x2 = SILENCE, y1 = SILENCE, y2 = SILENCE;
    for (let i = 0; i < samples.length; i++) {
        const x = samples[i], y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
        x2 = x1;
        x1 = x;
        y2 = y1;
        y1 = y;
        output[i] = y;
    }
    return output;
}

function blockPowers(buffer: StereoBuffer): number[] {
    const left = filtered(filtered(buffer.left, shelfBiquad()), lowCutBiquad()), right = filtered(filtered(buffer.right, shelfBiquad()), lowCutBiquad());
    const size = samplesIn(BLOCK_SECONDS), hop = samplesIn(BLOCK_HOP_SECONDS), powers: number[] = [];
    for (let start = 0; start === 0 || start + size <= buffer.length; start += hop) {
        let total = SILENCE;
        for (let i = start; i < Math.min(start + size, buffer.length); i++) total += left[i] * left[i] + right[i] * right[i];
        powers.push(total / size);
    }
    return powers;
}

function lufsOf(power: number): number {
    return LOUDNESS_OFFSET + DECIBELS_PER_POWER_DECADE * Math.log10(power);
}

function mean(values: readonly number[]): number {
    return values.reduce((total, value) => total + value, SILENCE) / values.length;
}

export function integratedLoudness(buffer: StereoBuffer): number {
    const audible = blockPowers(buffer).filter(power => lufsOf(power) > ABSOLUTE_GATE_LUFS);
    if (audible.length === 0) return SILENT_LUFS;
    const gate = lufsOf(mean(audible)) + RELATIVE_GATE_LU;
    return lufsOf(mean(audible.filter(power => lufsOf(power) > gate)));
}

export function loudestMoment(buffer: StereoBuffer): number {
    return lufsOf(Math.max(...blockPowers(buffer)));
}
