import {decayOf, smoothRise} from "./envelope";
import {FilterMode, StateVariableFilter} from "./filters";
import {RENDER_RATE_HZ, samplesIn} from "./renderRate";
import {StereoBuffer} from "./stereoBuffer";
import type {SeededNoise} from "./synthNoise";
import {SQUARE_WAVE, tableSample} from "./wavetable";

export type Drum = (velocity: number, noise: SeededNoise) => StereoBuffer;

const TWO_PI = 2 * Math.PI;
const SILENCE = 0;
const FULL = 1;
const HALF = 0.5;
const INAUDIBLE_DECAYS = 6;
const END_FADE_SECONDS = 0.004;

function monoDrum(seconds: number, sampleAt: (seconds: number, index: number) => number): StereoBuffer {
    const samples = new Float32Array(samplesIn(seconds));
    for (let i = 0; i < samples.length; i++) {
        const at = i / RENDER_RATE_HZ;
        samples[i] = sampleAt(at, i) * Math.min(FULL, (seconds - at) / END_FADE_SECONDS);
    }
    return StereoBuffer.duplicating(samples);
}

export interface SweptDrumSettings {
    readonly startHz: number;
    readonly endHz: number;
    readonly pitchDecaySeconds: number;
    readonly decaySeconds: number;
    readonly clickGain: number;
    readonly clickHz: number;
    readonly clickSeconds: number;
    readonly drive: number;
}

const CLICK_RESONANCE = 0.7;
const ATTACK_SECONDS = 0.0008;

export function sweptDrum(settings: SweptDrumSettings): Drum {
    return (velocity, noise) => {
        const click = new StateVariableFilter(FilterMode.BandPass, settings.clickHz, CLICK_RESONANCE);
        let phase = SILENCE;
        return monoDrum(settings.decaySeconds * INAUDIBLE_DECAYS, at => {
            phase += (settings.endHz + (settings.startHz - settings.endHz) * decayOf(at, settings.pitchDecaySeconds)) / RENDER_RATE_HZ;
            const body = Math.tanh(settings.drive * decayOf(at, settings.decaySeconds) * Math.sin(TWO_PI * phase)) / Math.tanh(settings.drive);
            const beater = settings.clickGain * velocity * decayOf(at, settings.clickSeconds) * click.filter(noise.next());
            return velocity * smoothRise(at, ATTACK_SECONDS) * (body + beater);
        });
    };
}

export interface SnareSettings {
    readonly toneHz: number;
    readonly overtoneRatio: number;
    readonly toneGain: number;
    readonly toneDecaySeconds: number;
    readonly wireHz: number;
    readonly wireResonance: number;
    readonly wireGain: number;
    readonly wireDecaySeconds: number;
    readonly airGain: number;
    readonly attackSeconds: number;
}

const SNARE_BEND = 0.35;
const SNARE_BEND_SECONDS = 0.012;
const SNARE_AIR_HZ = 5500;
const SNARE_DRIVE = 1.4;

export function snareDrum(settings: SnareSettings): Drum {
    return (velocity, noise) => {
        const wires = new StateVariableFilter(FilterMode.BandPass, settings.wireHz, settings.wireResonance), air = new StateVariableFilter(FilterMode.HighPass, SNARE_AIR_HZ, HALF);
        let phase = SILENCE;
        return monoDrum(Math.max(settings.toneDecaySeconds, settings.wireDecaySeconds) * INAUDIBLE_DECAYS, at => {
            phase += settings.toneHz * (FULL + SNARE_BEND * decayOf(at, SNARE_BEND_SECONDS)) / RENDER_RATE_HZ;
            const shell = settings.toneGain * decayOf(at, settings.toneDecaySeconds) * (Math.sin(TWO_PI * phase) + HALF * Math.sin(TWO_PI * phase * settings.overtoneRatio));
            const white = noise.next(), rattle = settings.wireGain * wires.filter(white) + settings.airGain * air.filter(white);
            const hit = shell + rattle * decayOf(at, settings.wireDecaySeconds);
            return velocity * smoothRise(at, settings.attackSeconds) * Math.tanh(SNARE_DRIVE * hit) / SNARE_DRIVE;
        });
    };
}

export interface CymbalSettings {
    readonly baseHz: number;
    readonly metalGain: number;
    readonly noiseGain: number;
    readonly highPassHz: number;
    readonly attackSeconds: number;
    readonly strikeDecaySeconds: number;
    readonly washGain: number;
    readonly washDecaySeconds: number;
}

const CYMBAL_RATIOS: readonly number[] = [1, 1.342, 1.2312, 1.6532, 1.9523, 2.1523];

export function cymbal(settings: CymbalSettings): Drum {
    return (velocity, noise) => {
        const seconds = INAUDIBLE_DECAYS * Math.max(settings.strikeDecaySeconds, settings.washGain > SILENCE ? settings.washDecaySeconds : SILENCE);
        const buffer = new StereoBuffer(samplesIn(seconds)), start = noise.next() + FULL;
        const washOf = (at: number): number => settings.washGain > SILENCE ? settings.washGain * decayOf(at, settings.washDecaySeconds) : SILENCE;
        const tables = CYMBAL_RATIOS.map(ratio => SQUARE_WAVE.tableFor(settings.baseHz * ratio));
        for (const channel of [buffer.left, buffer.right]) {
            const edge = new StateVariableFilter(FilterMode.HighPass, settings.highPassHz, HALF), second = new StateVariableFilter(FilterMode.HighPass, settings.highPassHz, HALF);
            for (let i = 0; i < channel.length; i++) {
                const at = i / RENDER_RATE_HZ;
                let metal = SILENCE;
                for (let partial = 0; partial < tables.length; partial++) {
                    const cycles = start * partial + settings.baseHz * CYMBAL_RATIOS[partial] * at;
                    metal += tableSample(tables[partial], cycles - Math.floor(cycles));
                }
                const raw = settings.metalGain * metal / tables.length + settings.noiseGain * noise.next();
                const level = decayOf(at, settings.strikeDecaySeconds) + washOf(at);
                channel[i] = velocity * smoothRise(at, settings.attackSeconds) * level * second.filter(edge.filter(raw)) * Math.min(FULL, (seconds - at) / END_FADE_SECONDS);
            }
        }
        return buffer;
    };
}

export interface NoiseDrumSettings {
    readonly centreHz: number;
    readonly resonance: number;
    readonly attackSeconds: number;
    readonly decaySeconds: number;
    readonly burstStartsSeconds: readonly number[];
    readonly burstDecaySeconds: number;
}

export function noiseDrum(settings: NoiseDrumSettings): Drum {
    const lastStart = settings.burstStartsSeconds[settings.burstStartsSeconds.length - 1];
    return (velocity, noise) => {
        const band = new StateVariableFilter(FilterMode.BandPass, settings.centreHz, settings.resonance);
        return monoDrum(lastStart + settings.decaySeconds * INAUDIBLE_DECAYS, at => {
            let level = SILENCE;
            for (const start of settings.burstStartsSeconds) {
                if (at < start) continue;
                const decaySeconds = start === lastStart ? settings.decaySeconds : settings.burstDecaySeconds;
                level = Math.max(level, smoothRise(at - start, settings.attackSeconds) * decayOf(at - start, decaySeconds));
            }
            return velocity * level * band.filter(noise.next());
        });
    };
}

