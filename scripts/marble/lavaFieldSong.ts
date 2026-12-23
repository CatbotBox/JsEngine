import {GLASS_BAR, HOLLOW_LOG, STONE_BAR} from "../audio/instruments/glassAndWood";
import {groupedMetre} from "../audio/metre";
import type {Song} from "../audio/songMaster";
import {melody} from "../audio/songParts";
import {AIRY_SOUND} from "./openAir";

const STEPS_PER_BEAT = 4;
const OCTAVE_UP = 12;
const SEVEN_EIGHT = groupedMetre(STEPS_PER_BEAT, [6, 4, 4]);

const LOGS = [
    "C3 . . . G3 . C3 . . . Eb3 . . .",
    "C3 . . . G3 . C3 . Bb2 . C3 . . .",
    "Ab2 . . . Eb3 . Ab2 . . . C3 . . .",
    "G2 . . . D3 . G2 . B2 . D3 . G3 .",
];
const STONES_LEFT = [
    "C5 . . . G5 . Eb5 . . . G5 . . .",
    "C5 . . . G5 . Ab5 . . . G5 . . .",
    "Ab4 . . . Eb5 . C5 . . . Eb5 . . .",
    "G4 . . . D5 . B4 . . . D5 . . .",
];
const STONES_RIGHT = [
    ". . Eb5 . . . . . C6 . . . Bb5 .",
    ". . Eb5 . . . . . C6 . . . D6 .",
    ". . C5 . . . . . Ab5 . . . G5 .",
    ". . B4 . . . . . G5 . . . F5 .",
];
const STONE_CALL = [
    "Eb6 . . D6 . . C6 . . . G5 . . .",
    ". . . . . . . . . . . . . .",
    "F6 . . Eb6 . . D6 . . . B5 . . .",
    ". . . . . . . . . . . . . .",
];
const SPLINTERS = [
    ". . . . . . . . . . . . . .",
    ". . . . . . . . G6 . . . C7 .",
    ". . . . . . . . . . . . . .",
    ". . . . . . . . B6 . . . D7 .",
];

export const LAVA_FIELD_SONG: Song = {
    ...AIRY_SOUND,
    file: "musicWorld4",
    beatsPerMinute: 146,
    seed: 20261504,
    metre: SEVEN_EIGHT,
    tracks: {
        logs: {voice: HOLLOW_LOG, level: -4.5, room: 0.12, looseSeconds: 0.003},
        left: {voice: STONE_BAR, level: -7, room: 0.18, pan: -0.5, looseSeconds: 0.003},
        right: {voice: STONE_BAR, level: -8.5, room: 0.18, pan: 0.5, looseSeconds: 0.003},
        splinters: {voice: GLASS_BAR, level: -14, room: 0.6, echo: 0.25, pan: 0.2},
    },
    sections: [
        {chords: ["Cm", "Cm", "Ab", "G"], parts: [melody("logs", LOGS, {transposeSemitones: OCTAVE_UP}), melody("splinters", SPLINTERS)]},
        {chords: ["Cm", "Cm", "Ab", "G"], parts: [melody("logs", LOGS, {transposeSemitones: OCTAVE_UP}), melody("left", STONES_LEFT)]},
        {chords: ["Cm", "Cm", "Ab", "G", "Cm", "Cm", "Ab", "G"], parts: [melody("logs", LOGS, {transposeSemitones: OCTAVE_UP}), melody("left", STONES_LEFT), melody("right", STONES_RIGHT), melody("splinters", SPLINTERS)]},
        {chords: ["Cm", "Cm", "Fm", "G"], parts: [melody("logs", LOGS, {transposeSemitones: OCTAVE_UP, decibels: -3}), melody("right", STONE_CALL, {decibels: 3}), melody("splinters", SPLINTERS)]},
        {chords: ["Cm", "Cm", "Ab", "G"], parts: [melody("logs", LOGS, {transposeSemitones: OCTAVE_UP}), melody("left", STONES_LEFT), melody("right", STONES_RIGHT)]},
    ],
    room: {decaySeconds: 2.2, size: 1.5, dampingHz: 5200, lowCutHz: 350, preDelaySeconds: 0.035},
    echo: {delaySteps: 7, feedback: 0.35, dampingHz: 5000},
};
