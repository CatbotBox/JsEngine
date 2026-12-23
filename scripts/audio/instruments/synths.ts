import {envelope} from "../envelope";
import {synthVoice} from "../voices/synthVoice";
import type {Voice} from "../voices/voice";
import {pulseWave, SAW_WAVE, SINE_WAVE, SQUARE_WAVE, TRIANGLE_WAVE} from "../wavetable";

const OCTAVE = 12;
const QUARTER_PULSE = pulseWave(0.25);
const EIGHTH_PULSE = pulseWave(0.125);
const LAZY_VIBRATO = {semitones: 0.14, hz: 5.2, delaySeconds: 0.22, fadeSeconds: 0.3};
const TIGHT_VIBRATO = {semitones: 0.2, hz: 6.4, delaySeconds: 0.13, fadeSeconds: 0.2};

export const CHIP_LEAD: Voice = synthVoice({
    layers: [
        {wave: QUARTER_PULSE, gain: 0.5, copies: 2, spreadCents: 9, width: 0.35},
        {wave: SAW_WAVE, gain: 0.32, copies: 3, spreadCents: 18, width: 0.8},
        {wave: TRIANGLE_WAVE, gain: 0.3, semitones: -OCTAVE},
    ],
    amplitude: envelope(0.004, 0.28, 0.66, 0.12),
    filter: {cutoffHz: 2400, keyTracking: 0.5, resonance: 0.9, envelopeOctaves: 1.6, velocityOctaves: 1, envelope: envelope(0.003, 0.22, 0.45, 0.12)},
    vibrato: LAZY_VIBRATO,
    scoopSemitones: 0.35,
});

export const HARD_LEAD: Voice = synthVoice({
    layers: [
        {wave: SQUARE_WAVE, gain: 0.45, copies: 2, spreadCents: 10, width: 0.3},
        {wave: SAW_WAVE, gain: 0.45, copies: 3, spreadCents: 24, width: 0.85},
        {wave: SAW_WAVE, gain: 0.2, semitones: -OCTAVE},
    ],
    amplitude: envelope(0.003, 0.2, 0.62, 0.08),
    filter: {cutoffHz: 2700, keyTracking: 0.4, resonance: 1.2, envelopeOctaves: 1.8, velocityOctaves: 1, envelope: envelope(0.002, 0.16, 0.4, 0.08)},
    vibrato: TIGHT_VIBRATO,
    drive: 1.6,
    scoopSemitones: 0.5,
});

export const CHIP_PLUCK: Voice = synthVoice({
    layers: [
        {wave: EIGHTH_PULSE, gain: 0.7, copies: 2, spreadCents: 8, width: 0.7},
        {wave: TRIANGLE_WAVE, gain: 0.25},
    ],
    amplitude: envelope(0.002, 0.11, 0.12, 0.09),
    filter: {cutoffHz: 1500, keyTracking: 0.5, resonance: 1.3, envelopeOctaves: 2.6, velocityOctaves: 1.4, envelope: envelope(0.001, 0.08, 0.05, 0.08)},
});

export const SAW_PAD: Voice = synthVoice({
    layers: [
        {wave: SAW_WAVE, gain: 0.5, copies: 5, spreadCents: 26, width: 1},
        {wave: TRIANGLE_WAVE, gain: 0.25, semitones: -OCTAVE},
    ],
    amplitude: envelope(0.35, 1.4, 0.82, 0.8),
    filter: {cutoffHz: 1100, keyTracking: 0.35, resonance: 0.7, envelopeOctaves: 1, velocityOctaves: 0.3, envelope: envelope(0.6, 1.6, 0.5, 0.8)},
});

export const DRIVEN_BASS: Voice = synthVoice({
    layers: [
        {wave: SAW_WAVE, gain: 0.55, copies: 2, spreadCents: 7, width: 0.15},
        {wave: SQUARE_WAVE, gain: 0.2},
        {wave: SINE_WAVE, gain: 0.5},
    ],
    amplitude: envelope(0.003, 0.16, 0.6, 0.05),
    filter: {cutoffHz: 420, keyTracking: 0.4, resonance: 1.3, envelopeOctaves: 2.1, velocityOctaves: 1, envelope: envelope(0.002, 0.1, 0.18, 0.05)},
    drive: 1.8,
    phasesLocked: true,
});

export const STRINGS: Voice = synthVoice({
    layers: [{wave: SAW_WAVE, gain: 0.5, copies: 5, spreadCents: 20, width: 0.9}],
    amplitude: envelope(0.12, 0.8, 0.85, 0.35),
    filter: {cutoffHz: 2000, keyTracking: 0.4, resonance: 0.7, envelopeOctaves: 0.7, velocityOctaves: 0.8, envelope: envelope(0.18, 0.8, 0.6, 0.3)},
    vibrato: {semitones: 0.1, hz: 5, delaySeconds: 0.2, fadeSeconds: 0.4},
});
