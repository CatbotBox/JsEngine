import type * as FileSystem from "fs";
import {dirname} from "path";
import {FULL_GAIN, SILENCE, TWO_PI, triangleWave} from "./soundSynth";
import {OnePoleLowPass} from "./synthNoise";
import {hzOf} from "./musicNotation";
import {encodeWav8} from "./wavFile";

export const MUSIC_SAMPLE_RATE_HZ = 16000;

export type Oscillator = (phaseCycles: number, cyclesPerSample: number) => number;

export interface Instrument {
    readonly oscillator: Oscillator;
    readonly gain: number;
    readonly attackSeconds: number;
    readonly decaySeconds: number;
    readonly sustainLevel: number;
    readonly releaseSeconds: number;
    readonly cutoffHz: number;
    readonly detuneCents: number;
    readonly vibratoSemitones: number;
    readonly vibratoHz: number;
    readonly vibratoDelaySeconds: number;
}

const BLEP_SPAN = 2;
const SAW_SLOPE = 2;
const CENTS_PER_OCTAVE = 1200;
const SEMITONES_PER_OCTAVE = 12;
const OCTAVE_RATIO = 2;
const HALF = 0.5;
const NO_DETUNE_CENTS = 0;

function polyBlep(phaseCycles: number, cyclesPerSample: number): number {
    if (phaseCycles < cyclesPerSample) {
        const t = phaseCycles / cyclesPerSample;
        return BLEP_SPAN * t - t * t - FULL_GAIN;
    }
    if (phaseCycles > FULL_GAIN - cyclesPerSample) {
        const t = (phaseCycles - FULL_GAIN) / cyclesPerSample;
        return t * t + BLEP_SPAN * t + FULL_GAIN;
    }
    return SILENCE;
}

export function pulseOscillator(dutyCycle: number): Oscillator {
    return (phaseCycles, cyclesPerSample) => {
        const naive = phaseCycles < dutyCycle ? FULL_GAIN : -FULL_GAIN;
        const fallingPhase = (phaseCycles + FULL_GAIN - dutyCycle) % FULL_GAIN;
        return naive + polyBlep(phaseCycles, cyclesPerSample) - polyBlep(fallingPhase, cyclesPerSample);
    };
}

export const sawOscillator: Oscillator = (phaseCycles, cyclesPerSample) => SAW_SLOPE * phaseCycles - FULL_GAIN - polyBlep(phaseCycles, cyclesPerSample);

export const triangleOscillator: Oscillator = phaseCycles => triangleWave(phaseCycles);

export function samplesOfSeconds(seconds: number): number {
    return Math.round(seconds * MUSIC_SAMPLE_RATE_HZ);
}

export function lowPassSmoothingOf(cutoffHz: number): number {
    return FULL_GAIN - Math.exp(-TWO_PI * cutoffHz / MUSIC_SAMPLE_RATE_HZ);
}

export class LoopTrack {
    public readonly samples: Float32Array;

    public constructor(lengthSamples: number) {
        this.samples = new Float32Array(lengthSamples);
    }

    public add(sampleIndex: number, value: number): void {
        this.samples[sampleIndex % this.samples.length] += value;
    }
}

function heldLevel(seconds: number, instrument: Instrument): number {
    if (seconds < instrument.attackSeconds) return seconds / instrument.attackSeconds;
    const decayed = Math.exp(-(seconds - instrument.attackSeconds) / instrument.decaySeconds);
    return instrument.sustainLevel + (FULL_GAIN - instrument.sustainLevel) * decayed;
}

function vibratoRatio(seconds: number, instrument: Instrument): number {
    if (seconds < instrument.vibratoDelaySeconds) return FULL_GAIN;
    const semitones = instrument.vibratoSemitones * Math.sin(TWO_PI * instrument.vibratoHz * (seconds - instrument.vibratoDelaySeconds));
    return Math.pow(OCTAVE_RATIO, semitones / SEMITONES_PER_OCTAVE);
}

export function playNote(track: LoopTrack, startSample: number, holdSamples: number, midi: number, instrument: Instrument): void {
    const releaseSamples = samplesOfSeconds(instrument.releaseSeconds), baseHz = hzOf(midi);
    const lowPass = new OnePoleLowPass(lowPassSmoothingOf(instrument.cutoffHz));
    const detuned = instrument.detuneCents !== NO_DETUNE_CENTS, spread = Math.pow(OCTAVE_RATIO, instrument.detuneCents / CENTS_PER_OCTAVE);
    let upperPhase = SILENCE, lowerPhase = SILENCE, level = SILENCE, releaseFrom = SILENCE;
    for (let i = 0; i < holdSamples + releaseSamples; i++) {
        const seconds = i / MUSIC_SAMPLE_RATE_HZ;
        if (i < holdSamples) level = releaseFrom = heldLevel(seconds, instrument);
        else level = releaseFrom * (FULL_GAIN - (i - holdSamples) / releaseSamples);
        const hz = baseHz * vibratoRatio(seconds, instrument);
        const upperStep = hz * spread / MUSIC_SAMPLE_RATE_HZ, lowerStep = hz / spread / MUSIC_SAMPLE_RATE_HZ;
        const upper = instrument.oscillator(upperPhase, upperStep);
        const tone = detuned ? HALF * (upper + instrument.oscillator(lowerPhase, lowerStep)) : upper;
        track.add(startSample + i, instrument.gain * level * lowPass.filter(tone));
        upperPhase = (upperPhase + upperStep) % FULL_GAIN;
        lowerPhase = (lowerPhase + lowerStep) % FULL_GAIN;
    }
}

export function writeMusic(fs: typeof FileSystem, path: string, samples: Float32Array): void {
    fs.mkdirSync(dirname(path), {recursive: true});
    fs.writeFileSync(path, encodeWav8(MUSIC_SAMPLE_RATE_HZ, samples));
}
