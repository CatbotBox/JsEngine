import {decayOf} from "./envelope";
import {ratioOfOctaves, RENDER_RATE_HZ, samplesIn} from "./renderRate";
import {panGains, StereoBuffer} from "./stereoBuffer";
import type {SeededNoise} from "./synthNoise";

export interface StruckModes {
    readonly count: number;
    readonly lowestHz: number;
    readonly highestHz: number;
    readonly decaySeconds: number;
    readonly highDecaySeconds: number;
    readonly tiltDecibelsPerOctave: number;
    readonly width: number;
}

const TWO_PI = 2 * Math.PI;
const INAUDIBLE_DECAYS = 7;
const UNEVEN_SPACING = 0.45;
const UNEVEN_LEVEL = 0.4;
const STRIKE_SECONDS = 0.0007;
const DECIBELS_PER_DECADE = 20;
const DECIMAL_BASE = 10;
const FULL = 1;
const LAST = 1;

export function struckModes(settings: StruckModes, noise: SeededNoise): StereoBuffer {
    const octaves = Math.log2(settings.highestHz / settings.lowestHz), buffer = new StereoBuffer(samplesIn(settings.decaySeconds * INAUDIBLE_DECAYS));
    for (let mode = 0; mode < settings.count; mode++) {
        const place = Math.max(0, (mode + UNEVEN_SPACING * noise.next()) / Math.max(LAST, settings.count - LAST)), hz = settings.lowestHz * ratioOfOctaves(octaves * place);
        const decaySeconds = settings.decaySeconds * Math.pow(settings.highDecaySeconds / settings.decaySeconds, place);
        const level = Math.pow(DECIMAL_BASE, settings.tiltDecibelsPerOctave * octaves * place / DECIBELS_PER_DECADE) * (FULL + UNEVEN_LEVEL * noise.next()) / Math.sqrt(settings.count);
        const pan = panGains(settings.width * noise.next()), step = TWO_PI * hz / RENDER_RATE_HZ, count = Math.min(buffer.length, samplesIn(decaySeconds * INAUDIBLE_DECAYS));
        for (let i = 0; i < count; i++) {
            const at = i / RENDER_RATE_HZ, sample = level * Math.min(FULL, at / STRIKE_SECONDS) * decayOf(at, decaySeconds) * Math.sin(step * i);
            buffer.left[i] += pan.left * sample;
            buffer.right[i] += pan.right * sample;
        }
    }
    return buffer;
}
