import {cymbal, noiseDrum, snareDrum, sweptDrum} from "../drumKit";
import type {KitPiece} from "../songArranger";

const TOM_SHAPE = {pitchDecaySeconds: 0.06, decaySeconds: 0.13, clickGain: 0.3, clickHz: 2200, clickSeconds: 0.004, drive: 1.6};

export const ELECTRONIC_KIT = {
    kick: {drum: sweptDrum({startHz: 190, endHz: 48, pitchDecaySeconds: 0.028, decaySeconds: 0.13, clickGain: 0.55, clickHz: 3200, clickSeconds: 0.004, drive: 1.9}), decibels: 0, pan: 0},
    snare: {
        drum: snareDrum({toneHz: 188, overtoneRatio: 1.78, toneGain: 0.75, toneDecaySeconds: 0.055, wireHz: 3100, wireResonance: 0.6, wireGain: 1.5, wireDecaySeconds: 0.085, airGain: 0.5, attackSeconds: 0.0008}),
        decibels: -3, pan: 0,
    },
    clap: {drum: noiseDrum({centreHz: 1500, resonance: 0.9, attackSeconds: 0.001, decaySeconds: 0.075, burstStartsSeconds: [0, 0.011, 0.023], burstDecaySeconds: 0.007}), decibels: -5, pan: 0.1},
    hat: {
        drum: cymbal({baseHz: 410, metalGain: 0.8, noiseGain: 0.5, highPassHz: 7200, attackSeconds: 0.0005, strikeDecaySeconds: 0.022, washGain: 0, washDecaySeconds: 0}),
        decibels: -10, pan: 0.25,
    },
    openHat: {
        drum: cymbal({baseHz: 410, metalGain: 0.8, noiseGain: 0.5, highPassHz: 6400, attackSeconds: 0.0008, strikeDecaySeconds: 0.09, washGain: 0.15, washDecaySeconds: 0.13}),
        decibels: -12, pan: 0.25,
    },
    ride: {
        drum: cymbal({baseHz: 620, metalGain: 1, noiseGain: 0.2, highPassHz: 5200, attackSeconds: 0.0006, strikeDecaySeconds: 0.035, washGain: 0.3, washDecaySeconds: 0.22}),
        decibels: -14, pan: -0.3,
    },
    crash: {
        drum: cymbal({baseHz: 330, metalGain: 0.5, noiseGain: 0.8, highPassHz: 3000, attackSeconds: 0.002, strikeDecaySeconds: 0.12, washGain: 0.7, washDecaySeconds: 0.5}),
        decibels: -11, pan: -0.2,
    },
    highTom: {drum: sweptDrum({startHz: 260, endHz: 150, ...TOM_SHAPE}), decibels: -3, pan: -0.35},
    lowTom: {drum: sweptDrum({startHz: 170, endHz: 88, ...TOM_SHAPE}), decibels: -2, pan: 0.35},
    shaker: {drum: noiseDrum({centreHz: 7800, resonance: 0.9, attackSeconds: 0.012, decaySeconds: 0.022, burstStartsSeconds: [0], burstDecaySeconds: 0.01}), decibels: -9, pan: -0.4},
} satisfies Readonly<Record<string, KitPiece>>;
