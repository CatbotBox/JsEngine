import type * as FileSystem from "fs";
import {dirname} from "path";
import {encodeWav16} from "./wavFile";

export const SAMPLE_RATE_HZ = 22050;
export const TWO_PI = 2 * Math.PI;
export const SILENCE = 0;

const PEAK_DBFS = -3;
const DECIBELS_PER_AMPLITUDE_DECADE = 20;
const DECIMAL_BASE = 10;
const PEAK_AMPLITUDE = Math.pow(DECIMAL_BASE, PEAK_DBFS / DECIBELS_PER_AMPLITUDE_DECADE);

export function sampleCountOf(seconds: number): number {
    return Math.round(seconds * SAMPLE_RATE_HZ);
}

export function secondsAt(sampleIndex: number): number {
    return sampleIndex / SAMPLE_RATE_HZ;
}

export function sineWave(phaseCycles: number): number {
    return Math.sin(TWO_PI * phaseCycles);
}

export function exponentialDecay(seconds: number, decaySeconds: number): number {
    return Math.exp(-seconds / decaySeconds);
}

export function exponentialSweepHz(startHz: number, endHz: number, progress: number): number {
    return startHz * Math.pow(endHz / startHz, progress);
}

export function normalizeToPeak(samples: Float32Array): Float32Array {
    let peak = SILENCE;
    for (let i = 0; i < samples.length; i++) peak = Math.max(peak, Math.abs(samples[i]));
    if (peak === SILENCE) return samples;
    const scale = PEAK_AMPLITUDE / peak;
    for (let i = 0; i < samples.length; i++) samples[i] *= scale;
    return samples;
}

export function writeSound(fs: typeof FileSystem, path: string, samples: Float32Array): void {
    fs.mkdirSync(dirname(path), {recursive: true});
    fs.writeFileSync(path, encodeWav16(SAMPLE_RATE_HZ, samples));
}
