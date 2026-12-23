import {envelopeLevel} from "../envelope";
import type {Envelope} from "../envelope";
import {FilterMode, StateVariableFilter} from "../filters";
import {RENDER_RATE_HZ, samplesIn} from "../renderRate";
import {StereoBuffer} from "../stereoBuffer";
import type {Voice} from "./voice";

export interface BlownVoiceSettings {
    readonly amplitude: Envelope;
    readonly resonance: number;
    readonly airGain: number;
    readonly toneGain: number;
    readonly hissGain: number;
    readonly hissHz: number;
}

const TWO_PI = 2 * Math.PI;
const HISS_RESONANCE = 0.6;

export function blownVoice(settings: BlownVoiceSettings): Voice {
    return (note, noise) => {
        const buffer = new StereoBuffer(samplesIn(note.holdSeconds + settings.amplitude.releaseSeconds));
        for (const channel of [buffer.left, buffer.right]) {
            const pipe = new StateVariableFilter(FilterMode.BandPass, note.hz, settings.resonance), hiss = new StateVariableFilter(FilterMode.BandPass, settings.hissHz, HISS_RESONANCE);
            for (let i = 0; i < channel.length; i++) {
                const at = i / RENDER_RATE_HZ, breath = noise.next(), level = note.velocity * envelopeLevel(at, note.holdSeconds, settings.amplitude);
                channel[i] = level * (settings.airGain * pipe.filter(breath) + settings.hissGain * hiss.filter(breath) + settings.toneGain * Math.sin(TWO_PI * note.hz * at));
            }
        }
        return buffer;
    };
}
