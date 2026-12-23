import {envelope} from "../envelope";
import {bodiedVoice} from "../voices/bodiedVoice";
import {pluckedVoice} from "../voices/pluckedVoice";
import {synthVoice} from "../voices/synthVoice";
import type {Voice} from "../voices/voice";
import {harmonicWave, SAW_WAVE} from "../wavetable";

const CHALUMEAU_WAVE = harmonicWave([1, 0.03, 0.62, 0.05, 0.36, 0.08, 0.2, 0.09, 0.13, 0.07, 0.06, 0.04]);

export const FIDDLE: Voice = bodiedVoice(synthVoice({
    layers: [{wave: SAW_WAVE, gain: 0.6}],
    amplitude: envelope(0.055, 0.3, 0.86, 0.09),
    filter: {cutoffHz: 3400, keyTracking: 0.25, resonance: 0.6, envelopeOctaves: 0.6, velocityOctaves: 1, envelope: envelope(0.09, 0.3, 0.6, 0.09)},
    vibrato: {semitones: 0.17, hz: 5.7, delaySeconds: 0.16, fadeSeconds: 0.25},
    breathGain: 0.045, scoopSemitones: 0.35,
}), 0.25, [{hz: 285, resonance: 5, gain: 0.7}, {hz: 460, resonance: 4.5, gain: 0.9}, {hz: 700, resonance: 4, gain: 0.6}, {hz: 1100, resonance: 3.5, gain: 0.5}, {hz: 2500, resonance: 2, gain: 0.9}, {hz: 3600, resonance: 2.5, gain: 0.5}]);

export const FOLK_CLARINET: Voice = bodiedVoice(synthVoice({
    layers: [{wave: CHALUMEAU_WAVE, gain: 0.7}],
    amplitude: envelope(0.035, 0.3, 0.88, 0.07),
    filter: {cutoffHz: 2600, keyTracking: 0.2, resonance: 0.6, envelopeOctaves: 0.5, velocityOctaves: 1, envelope: envelope(0.05, 0.3, 0.7, 0.08)},
    vibrato: {semitones: 0.05, hz: 4.6, delaySeconds: 0.3, fadeSeconds: 0.4},
    breathGain: 0.03, scoopSemitones: 0.15,
}), 0.8, [{hz: 1500, resonance: 2, gain: 0.35}]);

export const FOLK_LUTE: Voice = pluckedVoice({
    ringSeconds: 1.3, damping: 0.2, pickPosition: 0.13, pickHz: 6800, releaseSeconds: 0.3,
    body: [{hz: 210, resonance: 2.4, gain: 0.7}, {hz: 430, resonance: 2.6, gain: 0.7}, {hz: 980, resonance: 2, gain: 0.5}, {hz: 2400, resonance: 1.8, gain: 0.35}],
});

export const FOLK_BASS: Voice = pluckedVoice({
    ringSeconds: 1.5, damping: 0.55, pickPosition: 0.24, pickHz: 1300, releaseSeconds: 0.16,
    body: [{hz: 105, resonance: 1.4, gain: 0.7}, {hz: 230, resonance: 1.6, gain: 0.6}],
});
