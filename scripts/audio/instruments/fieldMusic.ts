import {envelope} from "../envelope";
import {bodiedVoice} from "../voices/bodiedVoice";
import {synthVoice} from "../voices/synthVoice";
import type {Voice} from "../voices/voice";
import {harmonicWave, SAW_WAVE, SINE_WAVE, TRIANGLE_WAVE} from "../wavetable";

const OPEN_PIPE_WAVE = harmonicWave([1, 0.55, 0.22, 0.1, 0.05, 0.03]);

export const LOW_TROMBONES: Voice = bodiedVoice(synthVoice({
    layers: [{wave: SAW_WAVE, gain: 0.55, copies: 3, spreadCents: 13, width: 0.6}],
    amplitude: envelope(0.028, 0.22, 0.6, 0.09),
    filter: {cutoffHz: 420, keyTracking: 0.35, resonance: 0.75, envelopeOctaves: 2.7, velocityOctaves: 1.6, envelope: envelope(0.04, 0.16, 0.35, 0.08)},
    breathGain: 0.03, drive: 1.5, scoopSemitones: 0.9,
}), 0.7, [{hz: 520, resonance: 2.2, gain: 0.8}, {hz: 1250, resonance: 2.6, gain: 0.7}, {hz: 2300, resonance: 3, gain: 0.35}]);

export const FIELD_FIFE: Voice = synthVoice({
    layers: [{wave: OPEN_PIPE_WAVE, gain: 0.6, copies: 3, spreadCents: 19, width: 0.7}],
    amplitude: envelope(0.012, 0.12, 0.8, 0.045),
    filter: {cutoffHz: 7500, keyTracking: 0.1, resonance: 0.7, envelopeOctaves: 0.3, velocityOctaves: 0.4, envelope: envelope(0.01, 0.1, 0.7, 0.05)},
    breathGain: 0.2, scoopSemitones: 0.9,
});

export const TUBA: Voice = synthVoice({
    layers: [
        {wave: SAW_WAVE, gain: 0.35},
        {wave: TRIANGLE_WAVE, gain: 0.55},
        {wave: SINE_WAVE, gain: 0.3},
    ],
    amplitude: envelope(0.014, 0.25, 0.65, 0.09),
    filter: {cutoffHz: 330, keyTracking: 0.4, resonance: 0.8, envelopeOctaves: 1.5, velocityOctaves: 1, envelope: envelope(0.02, 0.14, 0.35, 0.08)},
    drive: 1.3,
    scoopSemitones: 0.6,
    phasesLocked: true,
});
