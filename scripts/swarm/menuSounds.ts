import {crushed} from "../audio/digitalSound";
import {FilterMode} from "../audio/filters";
import {SoundCanvas} from "../audio/soundCanvas";
import {SQUARE_WAVE} from "../audio/wavetable";
import {broken, glitches, METALLIC_RATIO, modulated} from "./digitalParts";

export function blip(seed: number, hz: readonly number[]): SoundCanvas {
    const canvas = new SoundCanvas(0.2, seed);
    hz.forEach((pitch, index) => canvas.tone({wave: SQUARE_WAVE, from: pitch, to: pitch, bend: 1, gain: 0.6, attack: 0.0006, hold: 0.016, decay: 0.0025, start: 0.034 * index}));
    broken(canvas, {fromRateHz: 9000, toRateHz: 5000, bend: 0.02, attack: 0.0005, decay: 0.006}, {gain: 0.35});
    return canvas.through(buffer => crushed(buffer, {levels: 5, fromRateHz: 11025, toRateHz: 11025})).cut(FilterMode.HighPass, 500);
}

export function reroll(): SoundCanvas {
    const canvas = glitches(new SoundCanvas(0.34, 1153), {count: 9, start: 0, gap: 0.027, pitch: 0.8, gain: 0.6});
    broken(canvas, {fromRateHz: 13000, toRateHz: 4000, bend: 0.1, attack: 0.001, decay: 0.05}, {gain: 0.3});
    return canvas.through(buffer => crushed(buffer, {levels: 6, fromRateHz: 11025, toRateHz: 11025}));
}

export function skip(): SoundCanvas {
    const canvas = new SoundCanvas(0.32, 1154);
    modulated(canvas, {from: 1500, to: 170, bend: 0.06, ratio: METALLIC_RATIO, index: 2.5, indexDecay: 0.1, attack: 0.002, hold: 0.07, decay: 0.025}, {gain: 0.9});
    return canvas.through(buffer => crushed(buffer, {levels: 6, fromRateHz: 11025, toRateHz: 4000}));
}
