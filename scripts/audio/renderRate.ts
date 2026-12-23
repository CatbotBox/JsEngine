export const RENDER_RATE_HZ = 44100;

const DECIBELS_PER_DECADE = 20;
const DECIMAL_BASE = 10;
const OCTAVE_RATIO = 2;
const SEMITONES_PER_OCTAVE = 12;
const CENTS_PER_OCTAVE = 1200;

export function samplesIn(seconds: number): number {
    return Math.round(seconds * RENDER_RATE_HZ);
}

export function gainOfDecibels(decibels: number): number {
    return Math.pow(DECIMAL_BASE, decibels / DECIBELS_PER_DECADE);
}

export function ratioOfSemitones(semitones: number): number {
    return Math.pow(OCTAVE_RATIO, semitones / SEMITONES_PER_OCTAVE);
}

export function ratioOfCents(cents: number): number {
    return Math.pow(OCTAVE_RATIO, cents / CENTS_PER_OCTAVE);
}

export function ratioOfOctaves(octaves: number): number {
    return Math.pow(OCTAVE_RATIO, octaves);
}
