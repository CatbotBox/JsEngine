import {FilterMode} from "../audio/filters";
import {GLASS_BAR, HOLLOW_LOG, WOOD_BAR} from "../audio/instruments/glassAndWood";
import {LoopCanvas} from "../audio/loopCanvas";
import {SoundCanvas} from "../audio/soundCanvas";
import {SMALL_AIR} from "./openAir";

export interface BumpTake {
    readonly seed: number;
    readonly wood: string;
    readonly glass: string;
}

export function bump({seed, wood, glass}: BumpTake): SoundCanvas {
    return new SoundCanvas(0.45, seed)
        .play(WOOD_BAR, wood, {gain: 0.6, hold: 0.05})
        .play(GLASS_BAR, glass, {gain: 0.36, hold: 0.05, start: 0.002, velocity: 0.8})
        .room(SMALL_AIR, 0.2);
}

export function roll(): LoopCanvas {
    return new LoopCanvas(2, 1311)
        .noise({mode: FilterMode.BandPass, hz: 720, gain: 1, resonance: 1.6})
        .noise({mode: FilterMode.BandPass, hz: 2300, gain: 0.35, resonance: 2.2})
        .noise({mode: FilterMode.BandPass, hz: 340, gain: 0.7, resonance: 1.4})
        .throb(5, 0.3)
        .throb(1.5, 0.2)
        .knocks({perSecond: 11, hz: 960, gain: 0.12, decay: 0.012, unevenness: 0.9})
        .cut(FilterMode.HighPass, 160);
}

export function fall(): SoundCanvas {
    return new SoundCanvas(1, 1303)
        .noise({mode: FilterMode.BandPass, from: 2300, to: 360, bend: 0.18, gain: 2.4, attack: 0.03, hold: 0.2, decay: 0.06, resonance: 9})
        .tone({from: 1150, to: 180, bend: 0.18, gain: 0.32, attack: 0.02, hold: 0.21, decay: 0.05})
        .noise({mode: FilterMode.BandPass, from: 5200, to: 1500, bend: 0.2, gain: 0.22, attack: 0.08, hold: 0.12, decay: 0.06, width: 0.6})
        .room(SMALL_AIR, 0.5);
}

export function jump(): SoundCanvas {
    return new SoundCanvas(0.95, 1312)
        .tone({from: 190, to: 620, bend: 0.12, gain: 0.9, attack: 0.004, decay: 0.13, growlHz: 15, growlDepth: 0.1})
        .tone({from: 570, to: 1860, bend: 0.12, gain: 0.16, attack: 0.004, decay: 0.08, growlHz: 15, growlDepth: 0.1})
        .noise({mode: FilterMode.BandPass, from: 700, to: 3200, bend: 0.16, gain: 0.5, attack: 0.07, decay: 0.1, resonance: 1.5, width: 0.5})
        .play(WOOD_BAR, "E4", {gain: 0.35, hold: 0.02})
        .room(SMALL_AIR, 0.3);
}

export function jumpLanding(): SoundCanvas {
    return new SoundCanvas(0.5, 1313)
        .play(HOLLOW_LOG, "C4", {gain: 0.9, hold: 0.05})
        .play(WOOD_BAR, "B4", {gain: 0.4, hold: 0.02, start: 0.004})
        .play(GLASS_BAR, "E6", {gain: 0.16, hold: 0.02, start: 0.006, velocity: 0.6})
        .room(SMALL_AIR, 0.22);
}

export function conveyor(): LoopCanvas {
    return new LoopCanvas(1, 1314)
        .noise({mode: FilterMode.BandPass, hz: 480, gain: 0.35, resonance: 1.2})
        .throb(8, 0.6)
        .knocks({perSecond: 8, hz: 392, gain: 0.6, decay: 0.022, unevenness: 0.05})
        .knocks({perSecond: 8, hz: 1080, gain: 0.18, decay: 0.008, unevenness: 0.1})
        .knocks({perSecond: 4, hz: 196, gain: 0.4, decay: 0.035, unevenness: 0.04})
        .cut(FilterMode.HighPass, 120);
}
