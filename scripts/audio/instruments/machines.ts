import {modulatedVoice} from "../voices/modulatedVoice";
import {struckVoice} from "../voices/struckVoice";
import type {Voice} from "../voices/voice";

export const BROKEN_LEAD: Voice = modulatedVoice({ratio: 1, index: 3.4, indexDecay: 0.28, attack: 0.002, decay: 0.035, bendRatio: 1.5, bend: 0.006});
export const COLD_SIGNAL: Voice = modulatedVoice({ratio: 7, index: 1.1, indexDecay: 0.22, attack: 0.003, decay: 0.32, bendRatio: 1, bend: 1});
export const DATA_PULSE: Voice = modulatedVoice({ratio: 2, index: 2.6, indexDecay: 0.03, attack: 0.001, decay: 0.028, bendRatio: 2, bend: 0.003});

export const CRYSTAL_BELL: Voice = struckVoice({
    partials: [
        {ratio: 1, gain: 1, decaySeconds: 0.75},
        {ratio: 2, gain: 0.35, decaySeconds: 0.5},
        {ratio: 3.01, gain: 0.22, decaySeconds: 0.28},
        {ratio: 5.43, gain: 0.12, decaySeconds: 0.12},
        {ratio: 8.2, gain: 0.06, decaySeconds: 0.05},
    ],
    malletGain: 0.12, malletHz: 5200, malletSeconds: 0.006, attackSeconds: 0.0015, pitchDecayTracking: 0.5, hardness: 0.5, width: 0.35,
});
