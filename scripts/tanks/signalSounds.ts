import {FilterMode} from "../audio/filters";
import {FIELD_FIFE, LOW_TROMBONES, TUBA} from "../audio/instruments/fieldMusic";
import {buzzed, drumLine, FIELD_DRUMS, GREAT_DRUM, ROPE_SNARE} from "../audio/kits/fieldDrums";
import {withReflections} from "../audio/reflections";
import {SoundCanvas} from "../audio/soundCanvas";
import {struckModes} from "../audio/struckModes";
import {BARRACKS_WALL, HULL, LEVER_STEEL, OPEN_FIELD, SWITCH_STEEL} from "./firingRange";

const ROLL = drumLine(buzzed(ROPE_SNARE));
const SNARES = drumLine(ROPE_SNARE);

interface BrassHit {
    readonly start: number;
    readonly hold: number;
    readonly notes: string;
}

function rolls(canvas: SoundCanvas, strokes: readonly {readonly start: number; readonly velocity: number}[]): SoundCanvas {
    for (const {start, velocity} of strokes) canvas.add(noise => ROLL(velocity, noise), {gain: 0.75, start});
    return canvas;
}

function brassHits(canvas: SoundCanvas, hits: readonly BrassHit[]): SoundCanvas {
    for (const {start, hold, notes} of hits) {
        canvas
            .phrase(LOW_TROMBONES, [notes], [hold], 0.5, start)
            .play(TUBA, "C2", {gain: 0.6, start, hold})
            .add(noise => SNARES(1, noise), {gain: 0.9, start})
            .add(noise => GREAT_DRUM(1, noise), {gain: 0.35, start});
    }
    return canvas;
}

export function roundWon(): SoundCanvas {
    const canvas = rolls(new SoundCanvas(1.7, 1203), [{start: 0, velocity: 0.45}, {start: 0.11, velocity: 0.6}, {start: 0.22, velocity: 0.8}]);
    return brassHits(canvas, [{start: 0.36, hold: 0.08, notes: "G3+C4+E4"}, {start: 0.5, hold: 0.08, notes: "G3+C4+E4"}, {start: 0.64, hold: 0.42, notes: "C4+E4+G4"}])
        .phrase(FIELD_FIFE, ["G5", "C6", "E6+G6"], [0.14, 0.14, 0.42], 0.3, 0.36)
        .add(noise => FIELD_DRUMS.plate.drum(1, noise), {gain: 0.6, start: 0.64})
        .through(buffer => withReflections(buffer, OPEN_FIELD));
}

export function roundLost(): SoundCanvas {
    const canvas = new SoundCanvas(1.9, 1204);
    for (const {start, gain} of [{start: 0, gain: 0.45}, {start: 0.3, gain: 0.38}, {start: 0.6, gain: 0.5}]) canvas.add(noise => GREAT_DRUM(1, noise), {gain, start}).add(noise => ROPE_SNARE(1, noise), {gain, start});
    return canvas
        .phrase(LOW_TROMBONES, ["Eb3+Bb3", "D3+A3", "C3+G3"], [0.29, 0.29, 0.65], 1.1)
        .phrase(TUBA, ["Eb2", "D2", "C2"], [0.29, 0.29, 0.65], 0.35)
        .add(noise => struckModes({...HULL, decaySeconds: 0.32, lowestHz: 145}, noise), {gain: 0.55, start: 0.6})
        .through(buffer => withReflections(buffer, OPEN_FIELD));
}

export function newRecord(): SoundCanvas {
    const canvas = rolls(new SoundCanvas(1.9, 1231), [{start: 0, velocity: 0.4}, {start: 0.12, velocity: 0.5}, {start: 0.24, velocity: 0.62}, {start: 0.36, velocity: 0.75}, {start: 0.48, velocity: 0.9}]);
    return brassHits(canvas, [{start: 0.62, hold: 0.09, notes: "C4+E4"}, {start: 0.76, hold: 0.5, notes: "C4+E4+G4"}])
        .phrase(FIELD_FIFE, ["G5", "A5", "B5", "C6", "D6", "E6", "D6", "G6+E6"], [0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.14, 0.5], 0.5, 0.02)
        .add(noise => FIELD_DRUMS.plate.drum(1, noise), {gain: 0.7, start: 0.76})
        .through(buffer => withReflections(buffer, OPEN_FIELD));
}

export function powerUpPickup(): SoundCanvas {
    const canvas = new SoundCanvas(0.95, 1232);
    for (const {start, lowestHz, gain} of [{start: 0, lowestHz: 420, gain: 0.8}, {start: 0.07, lowestHz: 560, gain: 0.9}, {start: 0.14, lowestHz: 340, gain: 1.4}]) canvas.add(noise => struckModes({...LEVER_STEEL, lowestHz}, noise), {gain, start});
    return canvas
        .noise({from: 1500, to: 300, bend: 0.012, gain: 1.6, decay: 0.014, start: 0.14})
        .phrase(FIELD_FIFE, ["G5", "C6", "G6"], [0.06, 0.06, 0.2], 0.6, 0.16)
        .add(noise => ROPE_SNARE(1, noise), {gain: 0.5, start: 0.28})
        .through(buffer => withReflections(buffer, BARRACKS_WALL));
}

export function powerUpExpire(): SoundCanvas {
    const canvas = new SoundCanvas(0.75, 1233).phrase(FIELD_FIFE, ["G5", "Eb5"], [0.09, 0.16], 0.5);
    for (const {start, lowestHz, gain} of [{start: 0.12, lowestHz: 340, gain: 1.2}, {start: 0.2, lowestHz: 260, gain: 0.8}]) canvas.add(noise => struckModes({...LEVER_STEEL, lowestHz, decaySeconds: 0.07}, noise), {gain, start});
    return canvas.noise({mode: FilterMode.BandPass, from: 1900, to: 500, bend: 0.06, gain: 0.8, attack: 0.02, hold: 0.04, decay: 0.04, resonance: 0.8, start: 0.18}).through(buffer => withReflections(buffer, BARRACKS_WALL));
}

export function menuMove(): SoundCanvas {
    return new SoundCanvas(0.16, 1205)
        .add(noise => struckModes(SWITCH_STEEL, noise), {gain: 0.5})
        .add(noise => struckModes({...SWITCH_STEEL, lowestHz: 380}, noise), {gain: 1, start: 0.017})
        .noise({mode: FilterMode.BandPass, from: 700, to: 700, bend: 1, gain: 0.8, decay: 0.004, start: 0.017});
}

function lever(seed: number, ratchets: readonly number[], throwSeconds: number, lowestHz: number): SoundCanvas {
    const canvas = new SoundCanvas(0.5, seed);
    for (const start of ratchets) canvas.add(noise => struckModes(SWITCH_STEEL, noise), {gain: 0.8, start});
    return canvas
        .add(noise => struckModes({...LEVER_STEEL, lowestHz}, noise), {gain: 1.3, start: throwSeconds})
        .noise({from: 1400, to: 240, bend: 0.01, gain: 2, decay: 0.012, start: throwSeconds})
        .tone({from: 160, to: 82, bend: 0.012, gain: 0.35, decay: 0.022, start: throwSeconds})
        .through(buffer => withReflections(buffer, BARRACKS_WALL));
}

export function menuConfirm(): SoundCanvas {
    return lever(1206, [0, 0.026, 0.05], 0.082, 310);
}

export function menuBack(): SoundCanvas {
    return lever(1207, [0.05, 0.085], 0, 215);
}

export function menuDenied(): SoundCanvas {
    const canvas = new SoundCanvas(0.36, 1208);
    for (const start of [0, 0.085]) canvas.add(noise => struckModes({...HULL, lowestHz: 190, highestHz: 1500, decaySeconds: 0.035}, noise), {gain: 1.6, start}).noise({from: 700, to: 200, bend: 0.01, gain: 1.6, decay: 0.014, start});
    return canvas;
}
