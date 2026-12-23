import {FilterMode} from "../audio/filters";
import {withReflections} from "../audio/reflections";
import {SoundCanvas} from "../audio/soundCanvas";
import {struckModes} from "../audio/struckModes";
import {HULL, OPEN_FIELD} from "./firingRange";
import type {Take} from "./gunSounds";

const TORN_PLATE = {count: 24, lowestHz: 390, highestHz: 6800, decaySeconds: 0.085, highDecaySeconds: 0.02, tiltDecibelsPerOctave: -1.8, width: 0};
const SECOND_KNOCK_SECONDS = 0.062;

export function tankExplosion(): SoundCanvas {
    return new SoundCanvas(1.5, 1202)
        .noise({mode: FilterMode.HighPass, from: 700, to: 700, bend: 1, gain: 3, attack: 0.0003, decay: 0.012})
        .noise({from: 4200, to: 170, bend: 0.06, gain: 5, attack: 0.0005, decay: 0.15})
        .noise({mode: FilterMode.BandPass, from: 520, to: 190, bend: 0.12, gain: 2.6, attack: 0.002, decay: 0.2, resonance: 0.7})
        .tone({from: 120, to: 44, bend: 0.06, gain: 1, decay: 0.18})
        .drive(2.4)
        .add(noise => struckModes({...HULL, decaySeconds: 0.36, lowestHz: 120}, noise), {gain: 1.1, start: 0.03})
        .debris({count: 40, start: 0.12, span: 0.7, lowestHz: 900, highestHz: 5200, gain: 0.32, decay: 0.005, resonance: 1.1})
        .through(buffer => withReflections(buffer, OPEN_FIELD));
}

export function pieceLanding({seed, pitch}: Take): SoundCanvas {
    const plate = {...TORN_PLATE, lowestHz: TORN_PLATE.lowestHz * pitch, highestHz: TORN_PLATE.highestHz * Math.sqrt(pitch)};
    return new SoundCanvas(0.5, seed)
        .add(noise => struckModes(plate, noise), {gain: 1.5})
        .noise({from: 1500, to: 380, bend: 0.012, gain: 1.8, attack: 0.0006, decay: 0.018})
        .add(noise => struckModes({...plate, decaySeconds: 0.05}, noise), {gain: 0.55, start: SECOND_KNOCK_SECONDS * pitch})
        .debris({count: 7, start: 0.02, span: 0.14, lowestHz: 1100, highestHz: 4200, gain: 0.35, decay: 0.004, resonance: 1.2});
}
