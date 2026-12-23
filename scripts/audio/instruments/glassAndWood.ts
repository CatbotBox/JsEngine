import {envelope} from "../envelope";
import {blownVoice} from "../voices/blownVoice";
import {pluckedVoice} from "../voices/pluckedVoice";
import {struckVoice} from "../voices/struckVoice";
import type {Voice} from "../voices/voice";

export const WOOD_BAR: Voice = struckVoice({
    partials: [
        {ratio: 1, gain: 1, decaySeconds: 0.095},
        {ratio: 2.76, gain: 0.5, decaySeconds: 0.036},
        {ratio: 5.4, gain: 0.26, decaySeconds: 0.016},
        {ratio: 8.93, gain: 0.1, decaySeconds: 0.007},
    ],
    malletGain: 0.55, malletHz: 2100, malletSeconds: 0.003, attackSeconds: 0.0007, pitchDecayTracking: 0.5, hardness: 0.7, width: 0.1,
});

export const GLASS_BAR: Voice = struckVoice({
    partials: [
        {ratio: 1, gain: 1, decaySeconds: 0.9},
        {ratio: 1.0035, gain: 0.7, decaySeconds: 1.1},
        {ratio: 2.32, gain: 0.5, decaySeconds: 0.55},
        {ratio: 2.329, gain: 0.35, decaySeconds: 0.6},
        {ratio: 4.25, gain: 0.34, decaySeconds: 0.28},
        {ratio: 6.63, gain: 0.2, decaySeconds: 0.13},
        {ratio: 9.38, gain: 0.1, decaySeconds: 0.06},
    ],
    malletGain: 0.1, malletHz: 7800, malletSeconds: 0.0015, attackSeconds: 0.0012, pitchDecayTracking: 0.45, hardness: 0.35, width: 0.7,
});

export const BLOWN_BOTTLE: Voice = blownVoice({
    amplitude: envelope(0.16, 0.5, 0.75, 0.5), resonance: 38, airGain: 2.6, toneGain: 0.22, hissGain: 0.1, hissHz: 5200,
});

export const PORCELAIN_CUP: Voice = struckVoice({
    partials: [
        {ratio: 1, gain: 1, decaySeconds: 0.2},
        {ratio: 1.012, gain: 0.5, decaySeconds: 0.24},
        {ratio: 2.12, gain: 0.45, decaySeconds: 0.11},
        {ratio: 3.86, gain: 0.32, decaySeconds: 0.05},
        {ratio: 5.71, gain: 0.16, decaySeconds: 0.026},
    ],
    malletGain: 0.3, malletHz: 5200, malletSeconds: 0.0018, attackSeconds: 0.0006, pitchDecayTracking: 0.5, hardness: 0.5, width: 0.25,
});

export const GLASS_TUBE: Voice = struckVoice({
    partials: [
        {ratio: 1, gain: 1, decaySeconds: 1.3},
        {ratio: 2.004, gain: 0.32, decaySeconds: 0.8},
        {ratio: 2.76, gain: 0.3, decaySeconds: 0.4},
        {ratio: 5.38, gain: 0.12, decaySeconds: 0.14},
    ],
    malletGain: 0.08, malletHz: 3600, malletSeconds: 0.003, attackSeconds: 0.004, pitchDecayTracking: 0.4, hardness: 0.6, width: 0.6, tremoloHz: 3.1, tremoloDepth: 0.35,
});

export const STONE_BAR: Voice = struckVoice({
    partials: [
        {ratio: 1, gain: 1, decaySeconds: 0.17},
        {ratio: 2.71, gain: 0.55, decaySeconds: 0.07},
        {ratio: 5.15, gain: 0.4, decaySeconds: 0.03},
        {ratio: 8.4, gain: 0.22, decaySeconds: 0.014},
    ],
    malletGain: 0.7, malletHz: 4300, malletSeconds: 0.0022, attackSeconds: 0.0005, pitchDecayTracking: 0.45, hardness: 0.55, width: 0.15,
});

export const HOLLOW_LOG: Voice = struckVoice({
    partials: [
        {ratio: 1, gain: 1, decaySeconds: 0.085},
        {ratio: 1.94, gain: 0.55, decaySeconds: 0.05},
        {ratio: 3.35, gain: 0.3, decaySeconds: 0.022},
    ],
    malletGain: 0.6, malletHz: 1100, malletSeconds: 0.004, attackSeconds: 0.001, pitchDecayTracking: 0.2, hardness: 0.7, width: 0.2,
});

export const RUBBER_BAND: Voice = pluckedVoice({
    ringSeconds: 0.42, damping: 0.62, pickPosition: 0.42, pickHz: 1500, releaseSeconds: 0.09,
    body: [{hz: 330, resonance: 2.2, gain: 0.8}, {hz: 760, resonance: 2, gain: 0.45}],
});
