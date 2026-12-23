import {decayOf, smoothRise} from "./envelope";
import {RENDER_RATE_HZ, samplesIn} from "./renderRate";
import {StereoBuffer} from "./stereoBuffer";
import type {SeededNoise} from "./synthNoise";

export interface ModulatedTone {
    readonly from: number;
    readonly to: number;
    readonly bend: number;
    readonly ratio: number;
    readonly index: number;
    readonly indexDecay: number;
    readonly attack: number;
    readonly hold: number;
    readonly decay: number;
}

export interface BrokenNoise {
    readonly fromRateHz: number;
    readonly toRateHz: number;
    readonly bend: number;
    readonly attack: number;
    readonly decay: number;
}

export interface Crush {
    readonly levels: number;
    readonly fromRateHz: number;
    readonly toRateHz: number;
}

export interface Gate {
    readonly fromPerSecond: number;
    readonly toPerSecond: number;
    readonly openShare: number;
}

const TWO_PI = 2 * Math.PI;
const INAUDIBLE_DECAYS = 7;
const FULL = 1;
const GATE_EDGE_SECONDS = 0.0012;

export function modulatedTone(tone: ModulatedTone): StereoBuffer {
    const samples = new Float32Array(samplesIn(tone.attack + tone.hold + tone.decay * INAUDIBLE_DECAYS));
    let cycles = 0;
    for (let i = 0; i < samples.length; i++) {
        const at = i / RENDER_RATE_HZ, fading = at - tone.attack - tone.hold;
        cycles += tone.to * Math.pow(tone.from / tone.to, decayOf(at, tone.bend)) / RENDER_RATE_HZ;
        const index = tone.index * decayOf(at, tone.indexDecay), level = smoothRise(at, tone.attack) * (fading > 0 ? decayOf(fading, tone.decay) : FULL);
        samples[i] = level * Math.sin(TWO_PI * cycles + index * Math.sin(TWO_PI * tone.ratio * cycles));
    }
    return StereoBuffer.duplicating(samples);
}

export function brokenNoise(burst: BrokenNoise, noise: SeededNoise): StereoBuffer {
    const samples = new Float32Array(samplesIn(burst.attack + burst.decay * INAUDIBLE_DECAYS));
    let until = 0, held = 0;
    for (let i = 0; i < samples.length; i++) {
        const at = i / RENDER_RATE_HZ;
        if (--until <= 0) {
            held = noise.next();
            until = RENDER_RATE_HZ / (burst.toRateHz * Math.pow(burst.fromRateHz / burst.toRateHz, decayOf(at, burst.bend)));
        }
        samples[i] = held * smoothRise(at, burst.attack) * decayOf(Math.max(0, at - burst.attack), burst.decay);
    }
    return StereoBuffer.duplicating(samples);
}

export function crushed(buffer: StereoBuffer, {levels, fromRateHz, toRateHz}: Crush): StereoBuffer {
    const result = new StereoBuffer(buffer.length), peak = buffer.peak();
    let until = 0, left = 0, right = 0;
    for (let i = 0; i < buffer.length; i++) {
        if (--until <= 0) {
            left = Math.round(buffer.left[i] / peak * levels) / levels * peak;
            right = Math.round(buffer.right[i] / peak * levels) / levels * peak;
            until += RENDER_RATE_HZ / (fromRateHz * Math.pow(toRateHz / fromRateHz, i / buffer.length));
        }
        result.left[i] = left;
        result.right[i] = right;
    }
    return result;
}

export function gated(buffer: StereoBuffer, {fromPerSecond, toPerSecond, openShare}: Gate): StereoBuffer {
    const result = new StereoBuffer(buffer.length);
    let cycles = 0;
    for (let i = 0; i < buffer.length; i++) {
        const perSecond = fromPerSecond * Math.pow(toPerSecond / fromPerSecond, i / buffer.length), place = cycles - Math.floor(cycles);
        const sinceOpen = place / perSecond, untilShut = (openShare - place) / perSecond, level = Math.max(0, Math.min(FULL, sinceOpen / GATE_EDGE_SECONDS, untilShut / GATE_EDGE_SECONDS));
        result.left[i] = level * buffer.left[i];
        result.right[i] = level * buffer.right[i];
        cycles += perSecond / RENDER_RATE_HZ;
    }
    return result;
}
