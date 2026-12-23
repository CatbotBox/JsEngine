import {crushed, gated} from "../audio/digitalSound";
import {SoundCanvas} from "../audio/soundCanvas";
import {broken, GLASSY_RATIO, glitches, HOLLOW_RATIO, METALLIC_RATIO, modulated, signals} from "./digitalParts";
import type {NoteShape} from "./digitalParts";

const SHORT_SIGNAL: NoteShape = {ratio: HOLLOW_RATIO, index: 3.5, indexDecay: 0.06, hold: 0.05, decay: 0.012};
const HELD_SIGNAL: NoteShape = {ratio: HOLLOW_RATIO, index: 4.5, indexDecay: 0.32, hold: 0.42, decay: 0.09};
const GLASS_SIGNAL: NoteShape = {ratio: GLASSY_RATIO, index: 2.4, indexDecay: 0.05, hold: 0.03, decay: 0.03};
const EVEN_CRUSH = {levels: 12, fromRateHz: 13000, toRateHz: 13000};

export function waveStart(): SoundCanvas {
    const canvas = new SoundCanvas(1.2, 1141);
    broken(canvas, {fromRateHz: 900, toRateHz: 14000, bend: 0.2, attack: 0.24, decay: 0.02}, {gain: 0.5});
    signals(canvas, ["A3+E4", "A3+E4"], SHORT_SIGNAL, {start: 0, gap: 0.12, gain: 0.7});
    return signals(canvas, ["A4+E5+A2"], {...HELD_SIGNAL, hold: 0.24}, {start: 0.26, gap: 0, gain: 0.6}).through(buffer => crushed(buffer, EVEN_CRUSH)).echo(0.117, 0.3, 3);
}

export function gameOver(): SoundCanvas {
    const canvas = new SoundCanvas(2, 1142);
    for (const {ratio, pan} of [{ratio: 1, pan: -0.4}, {ratio: 1.189, pan: 0.4}, {ratio: 0.5, pan: 0}]) {
        modulated(canvas, {from: 784 * ratio, to: 62 * ratio, bend: 0.62, ratio: METALLIC_RATIO, index: 5, indexDecay: 0.9, attack: 0.004, hold: 1.05, decay: 0.12}, {gain: 0.6, pan});
    }
    broken(canvas, {fromRateHz: 14000, toRateHz: 1200, bend: 0.5, attack: 0.002, decay: 0.5}, {gain: 0.7});
    return canvas
        .tone({from: 130, to: 36, bend: 0.03, gain: 0.5, decay: 0.16, start: 1.28})
        .through(buffer => gated(buffer, {fromPerSecond: 22, toPerSecond: 3.2, openShare: 0.66}))
        .through(buffer => crushed(buffer, {levels: 14, fromRateHz: 14700, toRateHz: 2400}));
}

export function unlock(): SoundCanvas {
    const canvas = glitches(new SoundCanvas(1.9, 1143), {count: 14, start: 0, gap: 0.031, pitch: 0.9, gain: 0.3});
    signals(canvas, ["A4+E5", "D5+A5", "E5+B5"], SHORT_SIGNAL, {start: 0.44, gap: 0.1, gain: 0.55});
    return signals(canvas, ["A3+E5+A5+C#6"], HELD_SIGNAL, {start: 0.74, gap: 0, gain: 0.5}).through(buffer => crushed(buffer, EVEN_CRUSH)).echo(0.15, 0.3, 3);
}

export function newHighScore(): SoundCanvas {
    const canvas = new SoundCanvas(2.1, 1144);
    signals(canvas, ["A4", "C5", "E5", "A5", "C6", "E6", "A6", "E6", "A6"], GLASS_SIGNAL, {start: 0, gap: 0.052, gain: 0.7});
    signals(canvas, ["A3+E5+A5+E6"], {...HELD_SIGNAL, hold: 0.6}, {start: 0.47, gap: 0, gain: 0.5});
    return canvas
        .tone({from: 220, to: 55, bend: 0.03, gain: 0.6, hold: 0.1, decay: 0.16, start: 0.47})
        .through(buffer => gated(buffer, {fromPerSecond: 19.2, toPerSecond: 9.6, openShare: 0.8}))
        .through(buffer => crushed(buffer, EVEN_CRUSH))
        .echo(0.104, 0.35, 3);
}

export function augmentOffered(): SoundCanvas {
    const canvas = new SoundCanvas(1.3, 1145);
    broken(canvas, {fromRateHz: 1500, toRateHz: 15000, bend: 0.25, attack: 0.3, decay: 0.06}, {gain: 0.3});
    signals(canvas, ["D5", "G5", "A5", "D6", "G6"], GLASS_SIGNAL, {start: 0, gap: 0.06, gain: 0.7});
    return signals(canvas, ["D5+A5"], {...HELD_SIGNAL, hold: 0.16, decay: 0.05}, {start: 0.32, gap: 0, gain: 0.45}).through(buffer => crushed(buffer, EVEN_CRUSH)).echo(0.09, 0.42, 4);
}

export function augmentPicked(): SoundCanvas {
    const canvas = new SoundCanvas(1.25, 1146);
    signals(canvas, ["D4", "A4", "D5", "A5"], SHORT_SIGNAL, {start: 0, gap: 0.075, gain: 0.55});
    for (const start of [0, 0.075, 0.15, 0.225]) broken(canvas, {fromRateHz: 12000, toRateHz: 3000, bend: 0.02, attack: 0.0005, decay: 0.012}, {gain: 0.45, start});
    signals(canvas, ["D5+A5+D6"], HELD_SIGNAL, {start: 0.3, gap: 0, gain: 0.42});
    return canvas
        .tone({from: 170, to: 73.4, bend: 0.02, gain: 0.4, hold: 0.06, decay: 0.1, start: 0.3})
        .through(buffer => gated(buffer, {fromPerSecond: 13.3, toPerSecond: 13.3, openShare: 0.72}))
        .through(buffer => crushed(buffer, EVEN_CRUSH))
        .echo(0.113, 0.32, 2);
}
