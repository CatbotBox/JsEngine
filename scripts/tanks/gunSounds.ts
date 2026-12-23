import {FilterMode} from "../audio/filters";
import {LoopCanvas} from "../audio/loopCanvas";
import {withReflections} from "../audio/reflections";
import {SoundCanvas} from "../audio/soundCanvas";
import {struckModes} from "../audio/struckModes";
import {HULL, LEVER_STEEL, OPEN_FIELD} from "./firingRange";

const RICOCHET = {count: 14, lowestHz: 1250, highestHz: 7600, decaySeconds: 0.07, highDecaySeconds: 0.02, tiltDecibelsPerOctave: -1.5, width: 0};
const PLANK = {count: 12, lowestHz: 240, highestHz: 2300, decaySeconds: 0.028, highDecaySeconds: 0.006, tiltDecibelsPerOctave: -3, width: 0};
const NAILS = {count: 9, lowestHz: 1800, highestHz: 6500, decaySeconds: 0.018, highDecaySeconds: 0.006, tiltDecibelsPerOctave: -1, width: 0};
const PLANKS_FALLING: readonly {readonly start: number; readonly pitch: number}[] = [
    {start: 0, pitch: 1}, {start: 0.045, pitch: 1.4}, {start: 0.1, pitch: 0.82}, {start: 0.17, pitch: 1.6}, {start: 0.27, pitch: 1.1}, {start: 0.36, pitch: 1.35},
];
const PLANK_FALL = 0.12;

export interface Take {
    readonly seed: number;
    readonly pitch: number;
}

export function fire({seed, pitch}: Take): SoundCanvas {
    return new SoundCanvas(1.05, seed)
        .noise({mode: FilterMode.HighPass, from: 900, to: 900, bend: 1, gain: 3, attack: 0.0003, decay: 0.006})
        .noise({from: 5200 * pitch, to: 700 * pitch, bend: 0.03, gain: 4.2, attack: 0.0004, decay: 0.042})
        .noise({mode: FilterMode.BandPass, from: 620 * pitch, to: 260 * pitch, bend: 0.06, gain: 2.6, attack: 0.002, decay: 0.07, resonance: 0.8})
        .tone({from: 170 * pitch, to: 58, bend: 0.03, gain: 0.75, decay: 0.06})
        .add(noise => struckModes(HULL, noise), {gain: 0.9, start: 0.008})
        .drive(2.6)
        .through(buffer => withReflections(buffer, OPEN_FIELD))
        .debris({count: 14, start: 0.16, span: 0.4, lowestHz: 1500, highestHz: 5200, gain: 0.16, decay: 0.004, resonance: 1.2});
}

export function heavyFire(): SoundCanvas {
    return new SoundCanvas(1.35, 1211)
        .noise({mode: FilterMode.HighPass, from: 600, to: 600, bend: 1, gain: 3, attack: 0.0003, decay: 0.01})
        .noise({from: 3800, to: 320, bend: 0.045, gain: 4.6, attack: 0.0005, decay: 0.09})
        .noise({mode: FilterMode.BandPass, from: 430, to: 170, bend: 0.09, gain: 2.8, attack: 0.003, decay: 0.13, resonance: 0.8})
        .tone({from: 130, to: 42, bend: 0.045, gain: 1, decay: 0.12})
        .add(noise => struckModes({...HULL, lowestHz: 110, highestHz: 3600, decaySeconds: 0.3}, noise), {gain: 1.2, start: 0.012})
        .drive(2.6)
        .through(buffer => withReflections(buffer, OPEN_FIELD))
        .debris({count: 26, start: 0.2, span: 0.6, lowestHz: 1000, highestHz: 4200, gain: 0.2, decay: 0.005, resonance: 1.2});
}

export function shellBounce({seed, pitch}: Take): SoundCanvas {
    return new SoundCanvas(0.42, seed)
        .add(noise => struckModes({...RICOCHET, lowestHz: RICOCHET.lowestHz * pitch}, noise), {gain: 1.2})
        .noise({mode: FilterMode.BandPass, from: 2200, to: 900, bend: 0.01, gain: 1.4, attack: 0.0004, decay: 0.008})
        .tone({from: 3600 * pitch, to: 1250 * pitch, bend: 0.11, gain: 0.12, attack: 0.012, hold: 0.05, decay: 0.05, growlHz: 47, growlDepth: 0.03});
}

export function armorHit(): SoundCanvas {
    return new SoundCanvas(1, 1215)
        .noise({mode: FilterMode.HighPass, from: 1500, to: 1500, bend: 1, gain: 1.6, attack: 0.0003, decay: 0.006})
        .add(noise => struckModes({...HULL, lowestHz: 260, highestHz: 6400, decaySeconds: 0.17, highDecaySeconds: 0.04}, noise), {gain: 2})
        .add(noise => struckModes({...HULL, lowestHz: 140, highestHz: 1500, count: 10, decaySeconds: 0.09}, noise), {gain: 1.2})
        .tone({from: 210, to: 90, bend: 0.015, gain: 0.7, decay: 0.03})
        .drive(1.6)
        .through(buffer => withReflections(buffer, OPEN_FIELD));
}

export function crateHit({seed, pitch}: Take): SoundCanvas {
    return new SoundCanvas(0.24, seed)
        .add(noise => struckModes({...PLANK, lowestHz: PLANK.lowestHz * pitch}, noise), {gain: 1.6})
        .add(noise => struckModes(NAILS, noise), {gain: 0.35, start: 0.012})
        .noise({mode: FilterMode.BandPass, from: 1500, to: 600, bend: 0.015, gain: 2, attack: 0.0005, decay: 0.014, resonance: 0.7})
        .drive(1.7);
}

export function crateBreak(): SoundCanvas {
    const canvas = new SoundCanvas(0.95, 1219).noise({from: 4200, to: 500, bend: 0.03, gain: 3, attack: 0.0004, decay: 0.045}).tone({from: 150, to: 60, bend: 0.025, gain: 0.6, decay: 0.05});
    PLANKS_FALLING.forEach(({start, pitch}, index) => canvas.add(noise => struckModes({...PLANK, lowestHz: PLANK.lowestHz * pitch, highestHz: PLANK.highestHz * pitch}, noise), {gain: 1.7 * (1 - PLANK_FALL * index), start}));
    return canvas
        .drive(1.8)
        .add(noise => struckModes(NAILS, noise), {gain: 0.3, start: 0.22})
        .debris({count: 46, start: 0.03, span: 0.6, lowestHz: 700, highestHz: 4600, gain: 0.8, decay: 0.006, resonance: 1})
        .through(buffer => withReflections(buffer, OPEN_FIELD));
}

export function engine(): LoopCanvas {
    return new LoopCanvas(1, 1220)
        .noise({mode: FilterMode.BandPass, hz: 160, gain: 1.6, resonance: 1.2})
        .noise({mode: FilterMode.BandPass, hz: 620, gain: 0.5})
        .throb(14, 0.55)
        .knocks({perSecond: 14, hz: 74, gain: 1.4, decay: 0.03, unevenness: 0.3})
        .knocks({perSecond: 28, hz: 310, gain: 0.35, decay: 0.009, unevenness: 0.5})
        .knocks({perSecond: 7, hz: 1450, gain: 0.12, decay: 0.006, unevenness: 0.6})
        .drive(1.8)
        .cut(FilterMode.LowPass, 1900)
        .cut(FilterMode.HighPass, 60);
}

export function respawn(): SoundCanvas {
    const canvas = new SoundCanvas(1.15, 1221);
    [0, 0.09, 0.165, 0.23, 0.285].forEach((start, index) => canvas.add(noise => struckModes({...LEVER_STEEL, lowestHz: 260 + 45 * index, decaySeconds: 0.03}, noise), {gain: 0.8 + 0.08 * index, start}));
    for (const [index, start] of [0.36, 0.47, 0.565, 0.645, 0.715, 0.78].entries()) {
        canvas.noise({from: 1300, to: 240, bend: 0.02, gain: 2.6 - 0.25 * index, attack: 0.002, decay: 0.035, start}).tone({from: 120, to: 68, bend: 0.02, gain: 0.7, decay: 0.03, start});
    }
    return canvas.add(noise => struckModes({...HULL, decaySeconds: 0.12}, noise), {gain: 0.9, start: 0.36}).drive(1.6).through(buffer => withReflections(buffer, OPEN_FIELD));
}
