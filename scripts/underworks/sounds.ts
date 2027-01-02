import {FilterMode} from "../audio/filters";
import {SoundShape} from "../audio/sound";
import type {Sound} from "../audio/sound";
import {SoundCanvas} from "../audio/soundCanvas";
import {struckModes} from "../audio/struckModes";
import type {StruckModes} from "../audio/struckModes";

const {Mono} = SoundShape;
const SCRAP_IRON: StruckModes = {count: 18, lowestHz: 260, highestHz: 4200, decaySeconds: 0.06, highDecaySeconds: 0.014, tiltDecibelsPerOctave: -2.5, width: 0};
const RINGING_STEEL: StruckModes = {count: 9, lowestHz: 1046, highestHz: 6300, decaySeconds: 0.24, highDecaySeconds: 0.07, tiltDecibelsPerOctave: -3, width: 0};
const HOLLOW_PIPE: StruckModes = {count: 7, lowestHz: 392, highestHz: 3100, decaySeconds: 0.2, highDecaySeconds: 0.05, tiltDecibelsPerOctave: -3, width: 0};
const STRIKE_PITCHES = [1, 1.12, 0.9] as const;
const FIRST_STRIKE_SEED = 2101;

function strike(seed: number, pitch: number): SoundCanvas {
    return new SoundCanvas(0.3, seed)
        .noise({mode: FilterMode.BandPass, from: 2400 * pitch, to: 700 * pitch, bend: 0.012, gain: 1.8, attack: 0.0004, decay: 0.012, resonance: 0.8})
        .add(noise => struckModes({...SCRAP_IRON, lowestHz: SCRAP_IRON.lowestHz * pitch}, noise), {gain: 1.5})
        .tone({from: 190 * pitch, to: 80, bend: 0.014, gain: 0.6, decay: 0.03})
        .debris({count: 7, start: 0.05, span: 0.16, lowestHz: 1400, highestHz: 4600, gain: 0.25, decay: 0.005, resonance: 1.1})
        .drive(1.3);
}

function strikePerfect(): SoundCanvas {
    return new SoundCanvas(0.75, 2111)
        .noise({mode: FilterMode.HighPass, from: 1800, to: 1800, bend: 1, gain: 1.3, attack: 0.0003, decay: 0.006})
        .add(noise => struckModes({...SCRAP_IRON, lowestHz: 220}, noise), {gain: 1.5})
        .add(noise => struckModes(RINGING_STEEL, noise), {gain: 1.5, start: 0.004})
        .tone({from: 230, to: 70, bend: 0.018, gain: 0.9, decay: 0.045})
        .debris({count: 16, start: 0.05, span: 0.3, lowestHz: 1800, highestHz: 6200, gain: 0.25, decay: 0.005, resonance: 1.2})
        .drive(1.4);
}

function pieceFreed(): SoundCanvas {
    return new SoundCanvas(0.7, 2121)
        .noise({from: 2600, to: 260, bend: 0.05, gain: 1.8, attack: 0.002, decay: 0.06})
        .tone({from: 180, to: 520, bend: 0.06, gain: 0.5, attack: 0.004, decay: 0.07})
        .add(noise => struckModes(HOLLOW_PIPE, noise), {gain: 1.6, start: 0.05})
        .add(noise => struckModes({...HOLLOW_PIPE, lowestHz: 523}, noise), {gain: 1.1, start: 0.15});
}

function pieceCaught(): SoundCanvas {
    return new SoundCanvas(0.55, 2131)
        .tone({from: 659, to: 659, bend: 1, gain: 0.5, attack: 0.002, decay: 0.07})
        .tone({from: 988, to: 988, bend: 1, gain: 0.5, attack: 0.002, decay: 0.12, start: 0.07})
        .add(noise => struckModes({...HOLLOW_PIPE, lowestHz: 988, decaySeconds: 0.1}, noise), {gain: 0.5, start: 0.07});
}

function toolTaken(): SoundCanvas {
    return new SoundCanvas(0.4, 2141)
        .add(noise => struckModes({...SCRAP_IRON, lowestHz: 520}, noise), {gain: 1})
        .add(noise => struckModes({...RINGING_STEEL, lowestHz: 784, decaySeconds: 0.12}, noise), {gain: 1, start: 0.08})
        .noise({mode: FilterMode.BandPass, from: 1400, to: 700, bend: 0.03, gain: 0.8, attack: 0.002, decay: 0.03});
}

function pipeLaid(seed: number, pitch: number): SoundCanvas {
    return new SoundCanvas(0.3, seed)
        .add(noise => struckModes({...HOLLOW_PIPE, lowestHz: 440 * pitch, decaySeconds: 0.09}, noise), {gain: 1.3})
        .noise({mode: FilterMode.BandPass, from: 1900 * pitch, to: 900, bend: 0.02, gain: 1.1, attack: 0.0005, decay: 0.014})
        .add(noise => struckModes({...SCRAP_IRON, lowestHz: 620 * pitch}, noise), {gain: 0.5, start: 0.05});
}

function leak(): SoundCanvas {
    return new SoundCanvas(0.35, 2171).noise({mode: FilterMode.HighPass, from: 3200, to: 2400, bend: 0.1, gain: 1, attack: 0.02, decay: 0.07});
}

function valve(): SoundCanvas {
    return new SoundCanvas(1, 2181)
        .add(noise => struckModes({...SCRAP_IRON, lowestHz: 330, decaySeconds: 0.09}, noise), {gain: 0.9})
        .noise({mode: FilterMode.BandPass, from: 500, to: 2600, bend: 0.3, gain: 1.4, attack: 0.15, decay: 0.25, resonance: 0.8, start: 0.06});
}

function awake(): SoundCanvas {
    return new SoundCanvas(2.6, 2191)
        .tone({from: 48, to: 65, bend: 0.8, gain: 1, attack: 0.25, hold: 0.9, decay: 0.45})
        .tone({from: 98, to: 131, bend: 0.8, gain: 0.5, attack: 0.3, hold: 0.9, decay: 0.45})
        .noise({from: 300, to: 1800, bend: 0.6, gain: 1.1, attack: 0.3, decay: 0.5})
        .add(noise => struckModes({...SCRAP_IRON, lowestHz: 110, decaySeconds: 0.35}, noise), {gain: 1.6, start: 1.1})
        .tone({from: 523, to: 523, bend: 1, gain: 0.3, attack: 0.01, hold: 0.1, decay: 0.3, start: 1.2})
        .tone({from: 784, to: 784, bend: 1, gain: 0.3, attack: 0.01, hold: 0.1, decay: 0.45, start: 1.35});
}

function phrase(): SoundCanvas {
    return new SoundCanvas(0.2, 2151).tone({from: 420, to: 640, bend: 0.03, gain: 0.7, attack: 0.003, decay: 0.035}).tone({from: 840, to: 1280, bend: 0.03, gain: 0.2, attack: 0.003, decay: 0.025});
}

export const UNDERWORKS_SOUNDS: readonly Sound[] = [
    ...STRIKE_PITCHES.map((pitch, index) => ({file: index === 0 ? "strike" : `strike${index + 1}`, shape: Mono, loudness: -21, draw: () => strike(FIRST_STRIKE_SEED + index, pitch)})),
    {file: "strikePerfect", shape: Mono, loudness: -18, draw: strikePerfect},
    {file: "pieceFreed", shape: Mono, loudness: -18, draw: pieceFreed},
    {file: "pieceCaught", shape: Mono, loudness: -20, draw: pieceCaught},
    {file: "toolTaken", shape: Mono, loudness: -20, draw: toolTaken},
    {file: "pipeLaid", shape: Mono, loudness: -20, draw: () => pipeLaid(2161, 1)},
    {file: "pipeLaid2", shape: Mono, loudness: -20, draw: () => pipeLaid(2162, 1.12)},
    {file: "leak", shape: Mono, loudness: -27, draw: leak},
    {file: "valve", shape: Mono, loudness: -19, draw: valve},
    {file: "awake", shape: Mono, loudness: -15, draw: awake},
    {file: "phrase", shape: Mono, loudness: -23, draw: phrase},
];
