import {brokenNoise, modulatedTone} from "../audio/digitalSound";
import type {BrokenNoise, ModulatedTone} from "../audio/digitalSound";
import {hzOf, midiOf} from "../audio/musicNotation";
import type {Placement, SoundCanvas} from "../audio/soundCanvas";
import {SQUARE_WAVE} from "../audio/wavetable";

export const METALLIC_RATIO = 1.414;
export const HOLLOW_RATIO = 2;
export const GLASSY_RATIO = 3.5;

const GLITCH_HZ: readonly number[] = [2350, 820, 3100, 610, 1740, 440, 1180, 310, 730];
const GLITCH_PAN = 0.5;
const GLITCH_FALL = 0.075;

export interface NoteShape {
    readonly ratio: number;
    readonly index: number;
    readonly indexDecay: number;
    readonly hold: number;
    readonly decay: number;
}

export interface GlitchRun {
    readonly count: number;
    readonly start: number;
    readonly gap: number;
    readonly pitch: number;
    readonly gain: number;
}

export function modulated(canvas: SoundCanvas, tone: ModulatedTone, placement: Placement): SoundCanvas {
    return canvas.add(() => modulatedTone(tone), placement);
}

export function broken(canvas: SoundCanvas, burst: BrokenNoise, placement: Placement): SoundCanvas {
    return canvas.add(noise => brokenNoise(burst, noise), placement);
}

export function signal(canvas: SoundCanvas, names: readonly string[], {ratio, index, indexDecay, hold, decay}: NoteShape, placement: Placement): SoundCanvas {
    names.forEach((name, order) => {
        const hz = hzOf(midiOf(name)), pan = names.length === 1 ? 0 : order / (names.length - 1) - GLITCH_PAN;
        modulated(canvas, {from: hz * HOLLOW_RATIO, to: hz, bend: 0.004, ratio, index, indexDecay, attack: 0.001, hold, decay}, {pan, ...placement});
    });
    return canvas;
}

export function signals(canvas: SoundCanvas, names: readonly string[], shape: NoteShape, {start, gap, gain}: {readonly start: number; readonly gap: number; readonly gain: number}): SoundCanvas {
    names.forEach((name, order) => signal(canvas, name.split("+"), shape, {gain, start: start + gap * order}));
    return canvas;
}

export function glitches(canvas: SoundCanvas, {count, start, gap, pitch, gain}: GlitchRun): SoundCanvas {
    for (let index = 0; index < count; index++) {
        const hz = GLITCH_HZ[index % GLITCH_HZ.length] * pitch;
        canvas.tone({
            wave: SQUARE_WAVE, from: hz, to: hz, bend: 1, gain: gain * Math.max(GLITCH_FALL, 1 - GLITCH_FALL * index), attack: 0.0006, hold: 0.012, decay: 0.002, start: start + gap * index,
            pan: index % 2 === 0 ? -GLITCH_PAN : GLITCH_PAN,
        });
    }
    return canvas;
}
