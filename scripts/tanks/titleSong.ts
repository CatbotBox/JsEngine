import {FIELD_FIFE, LOW_TROMBONES, TUBA} from "../audio/instruments/fieldMusic";
import {FIELD_DRUMS} from "../audio/kits/fieldDrums";
import {groupedMetre} from "../audio/metre";
import type {Song} from "../audio/songMaster";
import {drums, melody, times} from "../audio/songParts";
import type {DrumBeat} from "../audio/songParts";
import {OPEN_FIELD} from "./firingRange";
import {FIELD_SOUND} from "./marchSound";

const STEPS_PER_BEAT = 6;
const RETREAT_TIME = groupedMetre(STEPS_PER_BEAT, [6, 6]);

const TAPS: DrumBeat = {snare: "x.....g...g.", great: "x..........."};
const TAPS_FLAM: DrumBeat = {snare: "x.....g.g.x.", great: "x.....g....."};
const STEP: DrumBeat = {snare: "X..g..x.g.g.", great: "X.....x....."};
const STEP_ROLL: DrumBeat = {snare: "X...........", buzz: "....x.x.x.X.", great: "X.....x....."};
const FULL_STEP: DrumBeat = {snare: "X.g.g.X.g.gg", great: "X.....X.....", tenorC: "....x.....x.", plate: "......g....."};
const FULL_ROLL: DrumBeat = {buzz: "x.x.x.X.X.X.", great: "X.....X.....", tenorA: "x.x.........", tenorC: "....x.x.....", tenorD: "........x.x."};
const LAST_STEP: DrumBeat = {snare: "X...........", great: "X.....g.....", tenorD: "X..........."};

const LONELY_FIFE = [
    "G5 - - - C6 - D6 - - - Eb6 -",
    "D6 - - - C6 - G5 - - - - -",
    "Ab5 - - - C6 - Bb5 - - - Ab5 -",
    "G5 - - - - - - - . . G5 -",
    "G5 - - - C6 - D6 - - - Eb6 -",
    "F6 - - - Eb6 - D6 - - - C6 -",
    "B5 - - - D6 - G5 - - - B5 -",
    "C6 - - - - - - - - . . .",
];
const EVENING_BRASS = [
    "C3+G3 - - - - - Bb2+G3 - - - - -",
    "Ab2+Eb3 - - - - - G2+D3 - - - - -",
    "F2+C3 - - - - - Bb2+F3 - - - - -",
    "Eb3+G3 - - - - - - - - . . .",
    "Ab2+C3 - - - - - C3+Eb3 - - - - -",
    "F2+Ab2 - - - - - G2+Bb2 - - - - -",
    "Ab2+D3 - - - - - G2+B2 - - - - -",
    "C3+G3 - - - - - - - - . . .",
];
const BRASS_TUNE = [
    "C3 - - - Eb3 - G3 - - - Eb3 -",
    "F3 - - - Eb3 - D3 - - - C3 -",
    "Ab3 - - - G3 - F3 - - - Eb3 -",
    "D3 - - - - - G2 - - - - -",
    "C3 - - - Eb3 - G3 - - - Bb3 -",
    "Ab3 - - - F3 - Eb3 - - - C3 -",
    "D3 - - - F3 - G3 - - - G2 -",
    "C3 - - - - - C3 - - . . .",
];
const TUBA_STEPS = [
    "C2 - - - . . G1 - - - . .",
    "F1 - - - . . G1 - - - . .",
    "Ab1 - - - . . F1 - - - . .",
    "G1 - - - . . G1 - - - . .",
    "C2 - - - . . Eb2 - - - . .",
    "F1 - - - . . Ab1 - - - . .",
    "G1 - - - . . G1 - - - . .",
    "C2 - - - . . C2 - - . . .",
];

export const TITLE_SONG: Song = {
    ...FIELD_SOUND,
    file: "musicTitle",
    beatsPerMinute: 63,
    seed: 20261305,
    metre: RETREAT_TIME,
    tracks: {
        fife: {voice: FIELD_FIFE, level: -7, room: 0.55, pan: 0.2, looseSeconds: 0.008, lowCutHz: 450},
        trombones: {voice: LOW_TROMBONES, level: -6, room: 0.3, pan: -0.25, looseSeconds: 0.012},
        tuba: {voice: TUBA, level: -9, room: 0.08, pan: 0.1, looseSeconds: 0.006},
    },
    kit: FIELD_DRUMS,
    drumLevel: -3,
    drumRoom: 0.4,
    reflections: OPEN_FIELD,
    sections: [
        {chords: times(8, "Cm"), parts: [melody("fife", LONELY_FIFE), drums([TAPS, TAPS, TAPS, TAPS_FLAM])]},
        {chords: times(8, "Cm"), parts: [melody("trombones", EVENING_BRASS), melody("fife", [". . . . . . . . . . . .", ". . . . . . . . . . G5 -", "C6 - - - - - - - - . . .", ". . . . . . . . . . . ."], {decibels: -6}), drums([STEP, STEP, STEP, STEP_ROLL])]},
        {
            chords: times(8, "Cm"),
            parts: [melody("trombones", BRASS_TUNE), melody("tuba", TUBA_STEPS), melody("fife", LONELY_FIFE, {decibels: -2}), drums([FULL_STEP, FULL_STEP, FULL_STEP, FULL_ROLL, FULL_STEP, FULL_STEP, FULL_ROLL, LAST_STEP])],
        },
    ],
    loudness: -18,
};
