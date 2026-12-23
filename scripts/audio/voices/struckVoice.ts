import {decayOf, smoothRise} from "../envelope";
import {FilterMode, StateVariableFilter} from "../filters";
import {RENDER_RATE_HZ, samplesIn} from "../renderRate";
import {panGains, StereoBuffer} from "../stereoBuffer";
import type {SeededNoise} from "../synthNoise";
import type {Voice, VoiceNote} from "./voice";

export interface Partial {
    readonly ratio: number;
    readonly gain: number;
    readonly decaySeconds: number;
}

export interface StruckVoiceSettings {
    readonly partials: readonly Partial[];
    readonly malletGain: number;
    readonly malletHz: number;
    readonly malletSeconds: number;
    readonly attackSeconds: number;
    readonly pitchDecayTracking: number;
    readonly hardness: number;
    readonly width: number;
    readonly tremoloHz?: number;
    readonly tremoloDepth?: number;
}

const DECAY_CENTRE_HZ = 523.25;
const INAUDIBLE_DECAYS = 6.5;
const HIGHEST_PARTIAL_HZ = 18000;
const MALLET_RESONANCE = 0.8;
const END_FADE_SECONDS = 0.01;
const FULL = 1;
const SILENCE = 0;
const TWO_PI = 2 * Math.PI;
const NO_TREMOLO = 0;
const HALF = 0.5;

function decaySecondsOf(partial: Partial, note: VoiceNote, settings: StruckVoiceSettings): number {
    return partial.decaySeconds * Math.pow(DECAY_CENTRE_HZ / note.hz, settings.pitchDecayTracking);
}

function addPartial(buffer: StereoBuffer, partial: Partial, index: number, note: VoiceNote, settings: StruckVoiceSettings, noise: SeededNoise): void {
    const hz = note.hz * partial.ratio;
    if (hz > HIGHEST_PARTIAL_HZ) return;
    const decaySeconds = decaySecondsOf(partial, note, settings), softness = Math.pow(note.velocity, settings.hardness * index);
    const pan = panGains(settings.width * noise.next()), step = TWO_PI * hz / RENDER_RATE_HZ;
    const falloff = decayOf(FULL / RENDER_RATE_HZ, decaySeconds), turn = FULL + FULL;
    let level = note.velocity * softness * partial.gain, previous = -Math.sin(step), current = SILENCE;
    const coefficient = turn * Math.cos(step);
    for (let i = 0; i < buffer.length; i++) {
        buffer.left[i] += pan.left * level * current;
        buffer.right[i] += pan.right * level * current;
        const next = coefficient * current - previous;
        previous = current;
        current = next;
        level *= falloff;
    }
}

function addMallet(buffer: StereoBuffer, note: VoiceNote, settings: StruckVoiceSettings, noise: SeededNoise): void {
    const filter = new StateVariableFilter(FilterMode.BandPass, settings.malletHz, MALLET_RESONANCE);
    const count = Math.min(buffer.length, samplesIn(settings.malletSeconds * INAUDIBLE_DECAYS));
    for (let i = 0; i < count; i++) {
        const click = settings.malletGain * note.velocity * decayOf(i / RENDER_RATE_HZ, settings.malletSeconds) * filter.filter(noise.next());
        buffer.left[i] += click;
        buffer.right[i] += click;
    }
}

export function struckVoice(settings: StruckVoiceSettings): Voice {
    const tremoloHz = settings.tremoloHz ?? NO_TREMOLO, tremoloDepth = settings.tremoloDepth ?? NO_TREMOLO;
    return (note, noise) => {
        const seconds = INAUDIBLE_DECAYS * Math.max(...settings.partials.map(partial => decaySecondsOf(partial, note, settings)));
        const buffer = new StereoBuffer(samplesIn(seconds));
        settings.partials.forEach((partial, index) => addPartial(buffer, partial, index, note, settings, noise));
        addMallet(buffer, note, settings, noise);
        for (let i = 0; i < buffer.length; i++) {
            const at = i / RENDER_RATE_HZ, level = smoothRise(at, settings.attackSeconds) * Math.min(FULL, (seconds - at) / END_FADE_SECONDS);
            const sway = HALF * tremoloDepth * Math.sin(TWO_PI * tremoloHz * at);
            buffer.left[i] *= level * (FULL + sway);
            buffer.right[i] *= level * (FULL - sway);
        }
        return buffer;
    };
}
