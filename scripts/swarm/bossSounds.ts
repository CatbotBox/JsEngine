import {crushed, gated} from "../audio/digitalSound";
import {SoundCanvas} from "../audio/soundCanvas";
import {SAW_WAVE, SQUARE_WAVE} from "../audio/wavetable";
import {broken, glitches, HOLLOW_RATIO, METALLIC_RATIO, modulated, signals} from "./digitalParts";

const ALARM_NOTES: readonly {readonly name: string; readonly start: number; readonly hold: number}[] = [
    {name: "A3+A2+E4", start: 0, hold: 0.11}, {name: "A3+A2+E4", start: 0.16, hold: 0.11}, {name: "F3+F2+C4", start: 0.32, hold: 0.22}, {name: "Eb3+Eb2+A3", start: 0.62, hold: 0.62},
];
const SIREN_LAYERS = [{hz: 467, wave: SQUARE_WAVE, gain: 0.45, pan: 0}, {hz: 471, wave: SAW_WAVE, gain: 0.4, pan: -0.6}, {hz: 463, wave: SAW_WAVE, gain: 0.4, pan: 0.6}, {hz: 233, wave: SQUARE_WAVE, gain: 0.35, pan: 0}];

export function bossWarning(): SoundCanvas {
    const canvas = new SoundCanvas(1.9, 1131);
    for (const {name, start, hold} of ALARM_NOTES) {
        signals(canvas, [name], {ratio: METALLIC_RATIO, index: 5, indexDecay: 0.5, hold, decay: 0.03}, {start, gap: 0, gain: 0.6});
        broken(canvas, {fromRateHz: 9000, toRateHz: 900, bend: 0.03, attack: 0.0006, decay: 0.03}, {gain: 0.7, start});
        canvas.tone({from: 170, to: 45, bend: 0.03, gain: 0.8, decay: 0.08, start});
    }
    return canvas.through(buffer => gated(buffer, {fromPerSecond: 37, toPerSecond: 37, openShare: 0.7})).through(buffer => crushed(buffer, {levels: 9, fromRateHz: 11025, toRateHz: 11025})).echo(0.17, 0.28, 2);
}

export function bossIntro(): SoundCanvas {
    const canvas = new SoundCanvas(2, 1132);
    for (const {hz, wave, gain, pan} of SIREN_LAYERS) canvas.tone({wave, from: hz, to: hz, bend: 1, gain, pan, attack: 0.03, hold: 1.25, decay: 0.07, growlHz: 1.45, growlDepth: 0.4});
    broken(canvas, {fromRateHz: 700, toRateHz: 9000, bend: 0.9, attack: 1.1, decay: 0.12}, {gain: 0.5});
    return canvas
        .tone({from: 46, to: 62, bend: 1, gain: 0.9, attack: 0.25, hold: 0.9, decay: 0.16})
        .through(buffer => gated(buffer, {fromPerSecond: 16, toPerSecond: 32, openShare: 0.78}))
        .through(buffer => crushed(buffer, {levels: 10, fromRateHz: 8000, toRateHz: 14000}));
}

export function bossDefeated(): SoundCanvas {
    const canvas = new SoundCanvas(3.3, 1133);
    canvas.tone({from: 230, to: 42, bend: 0.09, gain: 1, decay: 0.19});
    for (const pan of [-0.7, 0.7]) broken(canvas, {fromRateHz: 16000, toRateHz: 700, bend: 0.2, attack: 0.0006, decay: 0.2}, {gain: 0.8, pan});
    modulated(canvas, {from: 2400, to: 90, bend: 0.07, ratio: METALLIC_RATIO, index: 8, indexDecay: 0.2, attack: 0.001, hold: 0.02, decay: 0.12}, {gain: 0.6});
    const powerDown = new SoundCanvas(2.6, 1134);
    for (const {ratio, pan} of [{ratio: 1, pan: -0.5}, {ratio: 1.012, pan: 0.5}, {ratio: 0.5, pan: 0}]) modulated(powerDown, {from: 880 * ratio, to: 38 * ratio, bend: 0.75, ratio: HOLLOW_RATIO, index: 4, indexDecay: 1.2, attack: 0.01, hold: 1.7, decay: 0.14}, {gain: 0.5, pan});
    const stopping = gated(powerDown.finished(), {fromPerSecond: 30, toPerSecond: 3, openShare: 0.62});
    canvas.add(() => stopping, {gain: 0.8, start: 0.62});
    return glitches(canvas, {count: 34, start: 0.3, gap: 0.061, pitch: 0.7, gain: 0.3}).drive(1.4).through(buffer => crushed(buffer, {levels: 16, fromRateHz: 18000, toRateHz: 3200}));
}

export function heartbeat(): SoundCanvas {
    const canvas = new SoundCanvas(0.9, 1135);
    for (const {start, gain, hz} of [{start: 0, gain: 1, hz: 104}, {start: 0.24, gain: 0.7, hz: 92}]) {
        modulated(canvas, {from: hz * 2.4, to: 44, bend: 0.022, ratio: METALLIC_RATIO, index: 2.2, indexDecay: 0.03, attack: 0.003, hold: 0.015, decay: 0.045}, {gain, start});
        broken(canvas, {fromRateHz: 2600, toRateHz: 500, bend: 0.02, attack: 0.002, decay: 0.022}, {gain: 0.35 * gain, start});
    }
    return canvas.drive(1.4);
}
