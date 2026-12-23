import {crushed} from "../audio/digitalSound";
import {FilterMode} from "../audio/filters";
import {SoundCanvas} from "../audio/soundCanvas";
import {broken, glitches, GLASSY_RATIO, METALLIC_RATIO, modulated} from "./digitalParts";

export interface Take {
    readonly seed: number;
    readonly pitch: number;
}

export function shoot({seed, pitch}: Take): SoundCanvas {
    const canvas = new SoundCanvas(0.2, seed);
    modulated(canvas, {from: 2600 * pitch, to: 410 * pitch, bend: 0.018, ratio: METALLIC_RATIO, index: 3.2, indexDecay: 0.022, attack: 0.0008, hold: 0.004, decay: 0.026}, {gain: 1});
    broken(canvas, {fromRateHz: 15000, toRateHz: 4200, bend: 0.03, attack: 0.0005, decay: 0.02}, {gain: 0.6});
    return canvas.through(buffer => crushed(buffer, {levels: 9, fromRateHz: 14700, toRateHz: 7350})).cut(FilterMode.HighPass, 420);
}

export function enemyShot({seed, pitch}: Take): SoundCanvas {
    const canvas = new SoundCanvas(0.3, seed);
    modulated(canvas, {from: 210 * pitch, to: 860 * pitch, bend: 0.045, ratio: GLASSY_RATIO, index: 1.6, indexDecay: 0.09, attack: 0.004, hold: 0.045, decay: 0.022}, {gain: 0.9});
    modulated(canvas, {from: 105 * pitch, to: 430 * pitch, bend: 0.045, ratio: 1, index: 2.4, indexDecay: 0.08, attack: 0.004, hold: 0.04, decay: 0.022}, {gain: 0.5});
    return canvas.through(buffer => crushed(buffer, {levels: 7, fromRateHz: 6000, toRateHz: 9000}));
}

export function hit({seed, pitch}: Take): SoundCanvas {
    const canvas = new SoundCanvas(0.16, seed);
    broken(canvas, {fromRateHz: 11000 * pitch, toRateHz: 2600 * pitch, bend: 0.012, attack: 0.0004, decay: 0.014}, {gain: 1});
    modulated(canvas, {from: 1250 * pitch, to: 240 * pitch, bend: 0.009, ratio: METALLIC_RATIO, index: 4, indexDecay: 0.012, attack: 0.0006, hold: 0, decay: 0.017}, {gain: 0.8});
    return glitches(canvas, {count: 2, start: 0.028, gap: 0.021, pitch: pitch * 1.3, gain: 0.25}).through(buffer => crushed(buffer, {levels: 8, fromRateHz: 13000, toRateHz: 8000}));
}

export function burst({seed, pitch}: Take): SoundCanvas {
    const canvas = new SoundCanvas(0.62, seed).tone({from: 210 * pitch, to: 46, bend: 0.05, gain: 0.8, decay: 0.07});
    broken(canvas, {fromRateHz: 16000, toRateHz: 900 * pitch, bend: 0.11, attack: 0.0006, decay: 0.085}, {gain: 0.9});
    modulated(canvas, {from: 1500 * pitch, to: 130 * pitch, bend: 0.06, ratio: METALLIC_RATIO, index: 7, indexDecay: 0.09, attack: 0.001, hold: 0, decay: 0.07}, {gain: 0.6});
    return glitches(canvas, {count: 9, start: 0.05, gap: 0.034, pitch, gain: 0.34}).through(buffer => crushed(buffer, {levels: 11, fromRateHz: 16000, toRateHz: 3800}));
}

export function bomb(): SoundCanvas {
    const canvas = new SoundCanvas(2, 1121).tone({from: 190, to: 34, bend: 0.13, gain: 1.3, decay: 0.34});
    for (const pan of [-0.8, 0.8]) broken(canvas, {fromRateHz: 16000, toRateHz: 520, bend: 0.42, attack: 0.0008, decay: 0.34}, {gain: 1, pan});
    modulated(canvas, {from: 3200, to: 55, bend: 0.16, ratio: METALLIC_RATIO, index: 9, indexDecay: 0.4, attack: 0.001, hold: 0.1, decay: 0.22}, {gain: 0.8});
    glitches(canvas, {count: 26, start: 0.12, gap: 0.047, pitch: 0.8, gain: 0.32});
    return canvas.drive(1.5).through(buffer => crushed(buffer, {levels: 14, fromRateHz: 18000, toRateHz: 2600})).echo(0.19, 0.3, 2);
}
