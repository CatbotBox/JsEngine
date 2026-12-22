import {addNote, normalizeToPeak, sampleCountOf, sineWave, triangleWave} from "../audio/soundSynth";
import type {NoteEnvelope} from "../audio/soundSynth";

const G4_HZ = 392;
const C5_HZ = 523.25;
const E5_HZ = 659.25;
const G5_HZ = 783.99;
const A5_HZ = 880;
const D6_HZ = 1174.66;
const E6_HZ = 1318.51;
const A6_HZ = 1760;

interface JingleNote {
    readonly startSeconds: number;
    readonly seconds: number;
    readonly hz: number;
    readonly gain: number;
}

const MEDAL_SECONDS = 0.95;
const MEDAL_ENVELOPE: NoteEnvelope = {attackSeconds: 0.006, releaseSeconds: 0.12};
const MEDAL_OVERTONE_RATIO = 2;
const MEDAL_OVERTONE_GAIN = 0.4;
const MEDAL_NOTES: readonly JingleNote[] = [
    {startSeconds: 0, seconds: 0.11, hz: G4_HZ, gain: 0.8},
    {startSeconds: 0.13, seconds: 0.11, hz: G4_HZ, gain: 0.8},
    {startSeconds: 0.26, seconds: 0.69, hz: C5_HZ, gain: 0.8},
    {startSeconds: 0.26, seconds: 0.69, hz: E5_HZ, gain: 0.6},
    {startSeconds: 0.26, seconds: 0.69, hz: G5_HZ, gain: 0.6},
];

const NEW_BEST_SECONDS = 0.75;
const NEW_BEST_LOUDNESS = 0.65;
const NEW_BEST_ENVELOPE: NoteEnvelope = {attackSeconds: 0.003, releaseSeconds: 0.2};
const NEW_BEST_SHIMMER_RATIO = 3;
const NEW_BEST_SHIMMER_GAIN = 0.2;
const NEW_BEST_NOTES: readonly JingleNote[] = [
    {startSeconds: 0, seconds: 0.22, hz: A5_HZ, gain: 0.7},
    {startSeconds: 0.07, seconds: 0.22, hz: D6_HZ, gain: 0.7},
    {startSeconds: 0.14, seconds: 0.22, hz: E6_HZ, gain: 0.7},
    {startSeconds: 0.21, seconds: 0.24, hz: A6_HZ, gain: 0.8},
    {startSeconds: 0.35, seconds: 0.22, hz: E6_HZ, gain: 0.6},
    {startSeconds: 0.42, seconds: 0.33, hz: A6_HZ, gain: 1},
];

export function medalWonSamples(): Float32Array {
    const samples = new Float32Array(sampleCountOf(MEDAL_SECONDS));
    for (const note of MEDAL_NOTES) {
        const start = sampleCountOf(note.startSeconds), length = Math.min(sampleCountOf(note.seconds), samples.length - start);
        addNote(samples, start, length, note.hz, note.gain, triangleWave, MEDAL_ENVELOPE);
        addNote(samples, start, length, note.hz * MEDAL_OVERTONE_RATIO, note.gain * MEDAL_OVERTONE_GAIN, triangleWave, MEDAL_ENVELOPE);
    }
    return normalizeToPeak(samples);
}

export function newBestSamples(): Float32Array {
    const samples = new Float32Array(sampleCountOf(NEW_BEST_SECONDS));
    for (const note of NEW_BEST_NOTES) {
        const start = sampleCountOf(note.startSeconds), length = Math.min(sampleCountOf(note.seconds), samples.length - start);
        addNote(samples, start, length, note.hz, note.gain, sineWave, NEW_BEST_ENVELOPE);
        addNote(samples, start, length, note.hz * NEW_BEST_SHIMMER_RATIO, note.gain * NEW_BEST_SHIMMER_GAIN, sineWave, NEW_BEST_ENVELOPE);
    }
    return normalizeToPeak(samples).map(sample => sample * NEW_BEST_LOUDNESS);
}
