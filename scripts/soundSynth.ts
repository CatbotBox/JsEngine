import type * as FileSystem from "fs";
import {dirname} from "path";
import {encodeWav16} from "./wavFile";

export const SAMPLE_RATE_HZ = 22050;
export const TWO_PI = 2 * Math.PI;
export const SILENCE = 0;
export const FULL_GAIN = 1;

const PEAK_DBFS = -3;
const DECIBELS_PER_AMPLITUDE_DECADE = 20;
const DECIMAL_BASE = 10;
const PEAK_AMPLITUDE = Math.pow(DECIMAL_BASE, PEAK_DBFS / DECIBELS_PER_AMPLITUDE_DECADE);

const QUARTER_CYCLE = 0.25;
const HALF_CYCLE = 0.5;
const TRIANGLE_SLOPE = 4;

const MULBERRY32_INCREMENT = 0x6D2B79F5;
const MULBERRY32_FIRST_SHIFT = 15;
const MULBERRY32_SECOND_SHIFT = 7;
const MULBERRY32_THIRD_SHIFT = 14;
const MULBERRY32_ODD_MULTIPLIER = 61;
const LOWEST_BIT = 1;
const UINT32_RANGE = 2 ** 32;
const NOISE_SPAN = 2;
const NOISE_OFFSET = 1;

export type Waveform = (phaseCycles: number) => number;

export interface NoteEnvelope {
    readonly attackSeconds: number;
    readonly releaseSeconds: number;
}

export function sampleCountOf(seconds: number): number {
    return Math.round(seconds * SAMPLE_RATE_HZ);
}

export function secondsAt(sampleIndex: number): number {
    return sampleIndex / SAMPLE_RATE_HZ;
}

export function sineWave(phaseCycles: number): number {
    return Math.sin(TWO_PI * phaseCycles);
}

export function triangleWave(phaseCycles: number): number {
    const cycle = phaseCycles + QUARTER_CYCLE - Math.floor(phaseCycles + QUARTER_CYCLE);
    return FULL_GAIN - TRIANGLE_SLOPE * Math.abs(cycle - HALF_CYCLE);
}

export function attackReleaseGain(seconds: number, durationSeconds: number, envelope: NoteEnvelope): number {
    const rising = seconds / envelope.attackSeconds;
    const falling = (durationSeconds - seconds) / envelope.releaseSeconds;
    return Math.max(SILENCE, Math.min(FULL_GAIN, rising, falling));
}

export function exponentialDecay(seconds: number, decaySeconds: number): number {
    return Math.exp(-seconds / decaySeconds);
}

export function exponentialSweepHz(startHz: number, endHz: number, progress: number): number {
    return startHz * Math.pow(endHz / startHz, progress);
}

export class SeededNoise {
    private state: number;

    public constructor(seed: number) {
        this.state = seed >>> 0;
    }

    public next(): number {
        this.state = (this.state + MULBERRY32_INCREMENT) | 0;
        let mixed = this.state;
        mixed = Math.imul(mixed ^ (mixed >>> MULBERRY32_FIRST_SHIFT), mixed | LOWEST_BIT);
        mixed ^= mixed + Math.imul(mixed ^ (mixed >>> MULBERRY32_SECOND_SHIFT), mixed | MULBERRY32_ODD_MULTIPLIER);
        return ((mixed ^ (mixed >>> MULBERRY32_THIRD_SHIFT)) >>> 0) / UINT32_RANGE * NOISE_SPAN - NOISE_OFFSET;
    }
}

export class OnePoleLowPass {
    private output = SILENCE;

    public constructor(private readonly smoothing: number) {
    }

    public filter(input: number): number {
        this.output += this.smoothing * (input - this.output);
        return this.output;
    }
}

export function addNote(samples: Float32Array, startSample: number, lengthSamples: number, frequencyHz: number, gain: number, waveform: Waveform, envelope: NoteEnvelope): void {
    const durationSeconds = secondsAt(lengthSamples);
    for (let i = 0; i < lengthSamples; i++) {
        const seconds = secondsAt(i);
        samples[startSample + i] += gain * attackReleaseGain(seconds, durationSeconds, envelope) * waveform(frequencyHz * seconds);
    }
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
