import {FilterMode} from "../audio/filters";
import {GLASS_BAR, HOLLOW_LOG, PORCELAIN_CUP, WOOD_BAR} from "../audio/instruments/glassAndWood";
import {SoundCanvas} from "../audio/soundCanvas";
import {SMALL_AIR} from "./openAir";

const GATE_SHUT_SECONDS = 0.24;

export function switchOn(): SoundCanvas {
    return new SoundCanvas(0.9, 1331)
        .play(WOOD_BAR, "E4", {gain: 0.6, hold: 0.02})
        .play(PORCELAIN_CUP, "B5", {gain: 0.6, start: 0.05, hold: 0.05})
        .play(PORCELAIN_CUP, "E6", {gain: 0.7, start: 0.13, hold: 0.05})
        .room(SMALL_AIR, 0.25);
}

export interface TickTake {
    readonly seed: number;
    readonly velocity: number;
}

export function switchTick({seed, velocity}: TickTake): SoundCanvas {
    return new SoundCanvas(0.12, seed).play(WOOD_BAR, "B6", {gain: 0.8, hold: 0.01, velocity});
}

export function gateClose(): SoundCanvas {
    const canvas = new SoundCanvas(0.95, 1333).noise({mode: FilterMode.BandPass, from: 700, to: 1250, bend: 0.2, gain: 1.1, attack: 0.05, hold: 0.14, decay: 0.03, resonance: 2.4});
    [0.05, 0.1, 0.145, 0.185].forEach((start, index) => canvas.play(WOOD_BAR, "E5", {gain: 0.14 + 0.03 * index, start, hold: 0.01}));
    return canvas
        .play(HOLLOW_LOG, "A3", {gain: 1, start: GATE_SHUT_SECONDS, hold: 0.05})
        .play(HOLLOW_LOG, "E4", {gain: 0.6, start: GATE_SHUT_SECONDS + 0.006, hold: 0.05})
        .play(WOOD_BAR, "B4", {gain: 0.4, start: GATE_SHUT_SECONDS, hold: 0.02})
        .room(SMALL_AIR, 0.25);
}

export function sweeperHit(): SoundCanvas {
    return new SoundCanvas(0.75, 1334)
        .play(HOLLOW_LOG, "D4", {gain: 1, hold: 0.05})
        .play(WOOD_BAR, "D5", {gain: 0.6, hold: 0.02, start: 0.003})
        .play(GLASS_BAR, "C#6", {gain: 0.32, hold: 0.05, start: 0.008})
        .play(GLASS_BAR, "G6", {gain: 0.16, hold: 0.05, start: 0.05, velocity: 0.7})
        .room(SMALL_AIR, 0.25);
}
