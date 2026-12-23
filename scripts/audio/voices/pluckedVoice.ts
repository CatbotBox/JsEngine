import {decayOf, smoothRise} from "../envelope";
import {FilterMode, StateVariableFilter} from "../filters";
import {RENDER_RATE_HZ, samplesIn} from "../renderRate";
import {StereoBuffer} from "../stereoBuffer";
import type {SeededNoise} from "../synthNoise";
import type {Voice} from "./voice";

export interface BodyResonance {
    readonly hz: number;
    readonly resonance: number;
    readonly gain: number;
}

export interface PluckedVoiceSettings {
    readonly ringSeconds: number;
    readonly damping: number;
    readonly pickPosition: number;
    readonly pickHz: number;
    readonly body: readonly BodyResonance[];
    readonly releaseSeconds: number;
}

const RING_CENTRE_HZ = 220;
const RING_TRACKING = 0.5;
const SIXTY_DECIBELS = 0.001;
const FULL = 1;
const SILENCE = 0;
const SMALLEST_ALLPASS_DELAY = 0.2;
const RELEASE_DECAYS = 5;
const ATTACK_SECONDS = 0.0006;
const DC_BLOCK_HZ = 40;
const PICK_RESONANCE = 0.6;
const EXCITATION_LEVEL = 0.3;

function excitation(periodSamples: number, settings: PluckedVoiceSettings, velocity: number, noise: SeededNoise): Float32Array {
    const burst = new Float32Array(periodSamples), tone = new StateVariableFilter(FilterMode.LowPass, settings.pickHz * (SMALLEST_ALLPASS_DELAY + velocity), PICK_RESONANCE);
    const offset = Math.max(FULL, Math.round(periodSamples * settings.pickPosition));
    let mean = SILENCE;
    for (let i = 0; i < periodSamples; i++) {
        burst[i] = tone.filter(noise.next());
        mean += burst[i] / periodSamples;
    }
    const combed = burst.map((sample, i) => sample - mean - (burst[(i - offset + periodSamples) % periodSamples] - mean));
    const level = Math.sqrt(combed.reduce((total, sample) => total + sample * sample, SILENCE) / periodSamples);
    return level === SILENCE ? combed : combed.map(sample => EXCITATION_LEVEL * sample / level);
}

function string(hz: number, seconds: number, settings: PluckedVoiceSettings, velocity: number, noise: SeededNoise): Float32Array {
    const period = RENDER_RATE_HZ / hz - settings.damping, whole = Math.floor(period - SMALLEST_ALLPASS_DELAY), fraction = period - whole;
    const allpass = (FULL - fraction) / (FULL + fraction);
    const ringSeconds = settings.ringSeconds * Math.pow(RING_CENTRE_HZ / hz, RING_TRACKING), feedback = Math.pow(SIXTY_DECIBELS, FULL / (hz * ringSeconds));
    const line = excitation(whole, settings, velocity, noise), output = new Float32Array(samplesIn(seconds));
    let at = 0, lastLine = SILENCE, lastInput = SILENCE, lastOutput = SILENCE;
    for (let i = 0; i < output.length; i++) {
        const sample = line[at], smoothed = feedback * ((FULL - settings.damping) * sample + settings.damping * lastLine);
        const tuned = allpass * smoothed + lastInput - allpass * lastOutput;
        lastLine = sample;
        lastInput = smoothed;
        lastOutput = tuned;
        line[at] = tuned;
        output[i] = sample;
        if (++at === whole) at = 0;
    }
    return output;
}

export function pluckedVoice(settings: PluckedVoiceSettings): Voice {
    return (note, noise) => {
        const seconds = note.holdSeconds + settings.releaseSeconds, dry = string(note.hz, seconds, settings, note.velocity, noise);
        const blocker = new StateVariableFilter(FilterMode.HighPass, DC_BLOCK_HZ, Math.SQRT1_2);
        const body = settings.body.map(peak => ({gain: peak.gain, filter: new StateVariableFilter(FilterMode.BandPass, peak.hz, peak.resonance)}));
        for (let i = 0; i < dry.length; i++) {
            const at = i / RENDER_RATE_HZ, input = blocker.filter(dry[i]);
            let sample = input;
            for (const peak of body) sample += peak.gain * peak.filter.filter(input);
            const release = at < note.holdSeconds ? FULL : decayOf(at - note.holdSeconds, settings.releaseSeconds / RELEASE_DECAYS) * (seconds - at) / settings.releaseSeconds;
            dry[i] = sample * note.velocity * smoothRise(at, ATTACK_SECONDS) * release;
        }
        return StereoBuffer.duplicating(dry);
    };
}
