import {GLASS_TUBE, PORCELAIN_CUP, WOOD_BAR} from "../audio/instruments/glassAndWood";
import {groupedMetre} from "../audio/metre";
import type {Song} from "../audio/songMaster";
import {melody} from "../audio/songParts";
import {AIRY_SOUND} from "./openAir";

const STEPS_PER_BEAT = 4;
const OCTAVE_UP = 12;
const FIVE_EIGHT = groupedMetre(STEPS_PER_BEAT, [4, 6]);

const COGS_LEFT = ["F#5 . . . C#6 . . . A5 .", "F#5 . . . C#6 . . . B5 .", "F#5 . . . C#6 . . . A5 .", "E5 . . . B5 . . . G#5 ."];
const COGS_RIGHT = [". . E6 . . . F#6 . . .", ". . E6 . . . . . F#6 .", ". . E6 . . . F#6 . . .", ". . D6 . . . . . . ."];
const LOW_COGS_LEFT = ["D5 . . . A5 . . . F#5 .", "D5 . . . A5 . . . F#5 .", "E5 . . . B5 . . . G#5 .", "C#5 . . . G#5 . . . . ."];
const LOW_COGS_RIGHT = [". . C#6 . . . E6 . . .", ". . C#6 . . . . . E6 .", ". . D6 . . . E6 . . .", ". . B5 . . . . . . ."];
const TICKS = ["C#7 . . . . . . . . .", ". . . . C#7 . . . . ."];
const TUBE_TUNE = [
    "C#6 - - - - - - - - -", "- - - - A5 - - - - -", "B5 - - - - - - - - -", ". . . . . . . . . .",
    "E6 - - - - - - - - -", "- - - - C#6 - - - - -", "F#6 - - - - - - - - -", ". . . . . . . . . .",
];
const TUBE_ANSWER = [
    "A5 - - - - - - - - -", ". . . . F#5 - - - - -", "G#5 - - - - - - - - -", ". . . . . . . . . .",
    "C#6 - - - - - - - - -", ". . . . A5 - - - - -", "E6 - - - - - - - - -", ". . . . . . . . . .",
];

export const ENGINE_ROOM_SONG: Song = {
    ...AIRY_SOUND,
    file: "musicWorld2",
    beatsPerMinute: 116,
    seed: 20261502,
    metre: FIVE_EIGHT,
    tracks: {
        left: {voice: PORCELAIN_CUP, level: -6, room: 0.14, pan: -0.5, looseSeconds: 0.003},
        right: {voice: PORCELAIN_CUP, level: -8.5, room: 0.14, pan: 0.5, looseSeconds: 0.003},
        tubes: {voice: GLASS_TUBE, level: -7, room: 0.5, echo: 0.15, looseSeconds: 0.008},
        ticks: {voice: WOOD_BAR, level: -16, room: 0.3, pan: 0.2},
    },
    sections: [
        {chords: ["F#m", "F#m", "F#m", "E"], parts: [melody("left", COGS_LEFT), melody("ticks", TICKS)]},
        {chords: ["F#m", "F#m", "F#m", "E", "F#m", "F#m", "F#m", "E"], parts: [melody("left", COGS_LEFT), melody("right", COGS_RIGHT), melody("tubes", TUBE_TUNE)]},
        {chords: ["D", "D", "E", "C#m", "D", "D", "E", "C#m"], parts: [melody("left", LOW_COGS_LEFT), melody("right", LOW_COGS_RIGHT), melody("tubes", TUBE_ANSWER), melody("ticks", TICKS)]},
        {chords: ["F#m", "F#m", "F#m", "E"], parts: [melody("right", COGS_RIGHT), melody("ticks", TICKS)]},
        {chords: ["F#m", "F#m", "F#m", "E"], parts: [melody("left", COGS_LEFT), melody("right", COGS_RIGHT), melody("tubes", TUBE_TUNE.slice(4), {transposeSemitones: OCTAVE_UP, decibels: -4})]},
    ],
    room: {decaySeconds: 1.9, size: 1.2, dampingHz: 7000, lowCutHz: 500, preDelaySeconds: 0.025},
    echo: {delaySteps: 5, feedback: 0.3, dampingHz: 6000},
};
