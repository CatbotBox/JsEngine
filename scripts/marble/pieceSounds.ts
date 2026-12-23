import {FilterMode} from "../audio/filters";
import {GLASS_BAR, WOOD_BAR} from "../audio/instruments/glassAndWood";
import {SoundCanvas} from "../audio/soundCanvas";
import {SMALL_AIR} from "./openAir";

const RUBBER = {bend: 0.055, attack: 0.004, growlHz: 13, growlDepth: 0.11};

const GEM_TOUCHES = [{start: 0, gain: 0.7}, {start: 0.085, gain: 0.75}, {start: 0.17, gain: 0.35}];

export interface GemTake {
    readonly seconds: number;
    readonly seed: number;
    readonly notes: readonly string[];
}

export function gem({seconds, seed, notes}: GemTake): SoundCanvas {
    const canvas = new SoundCanvas(seconds, seed);
    GEM_TOUCHES.forEach(({start, gain}, index) => canvas.play(GLASS_BAR, notes[index], {gain, start, hold: 0.1, pan: 0.4 * (index - 1)}));
    return canvas.room(SMALL_AIR, 0.35);
}

export function bumper(): SoundCanvas {
    return new SoundCanvas(1, 1304)
        .tone({...RUBBER, from: 215, to: 430, gain: 1, decay: 0.095})
        .tone({...RUBBER, from: 645, to: 1290, gain: 0.2, decay: 0.055})
        .tone({...RUBBER, from: 1075, to: 2150, gain: 0.09, decay: 0.035})
        .play(WOOD_BAR, "A4", {gain: 0.3, hold: 0.02})
        .play(GLASS_BAR, "E6", {gain: 0.36, start: 0.05, hold: 0.05, velocity: 0.7})
        .room(SMALL_AIR, 0.35);
}

export function boost(): SoundCanvas {
    return new SoundCanvas(1, 1321)
        .noise({mode: FilterMode.BandPass, from: 520, to: 2600, bend: 0.17, gain: 2.2, attack: 0.12, hold: 0.05, decay: 0.12, resonance: 5, width: 0.4})
        .noise({mode: FilterMode.BandPass, from: 1500, to: 6500, bend: 0.17, gain: 0.5, attack: 0.15, hold: 0.04, decay: 0.12, width: 1})
        .play(WOOD_BAR, "B4", {gain: 0.3, hold: 0.02})
        .room(SMALL_AIR, 0.4);
}
