import {BLOWN_BOTTLE, GLASS_BAR, RUBBER_BAND} from "../audio/instruments/glassAndWood";
import {groupedMetre} from "../audio/metre";
import type {Song} from "../audio/songMaster";
import {melody} from "../audio/songParts";
import {AIRY_SOUND} from "./openAir";

const STEPS_PER_BEAT = 4;
const FIVE_FOUR = groupedMetre(STEPS_PER_BEAT, [6, 6, 4, 4]);

const BOUNCE = [
    "A3 . . . . . E4 . . . . . C#4 . . . E4 . . .",
    "A3 . . . . . E4 . . . F#4 . E4 . . . C#4 . . .",
    "D4 . . . . . A4 . . . . . F#4 . . . A4 . . .",
    "E4 . . . . . B4 . . . . . . . . . . . . .",
];
const BOTTLES_LOW = [
    "A4 - - - - . . . . . . . C#5 - - . . . . .",
    ". . . . . . A4 - - - - . E5 - - - - - . .",
    "F#4 - - - - . . . . . . . A4 - - . . . . .",
    "B4 - - - - - - - - - . . . . . . . . . .",
];
const BOTTLES_HIGH = [
    ". . . . . . E5 - - - . . . . . . A5 - - .",
    ". . . . . . . . . . . . . . . . . . . .",
    ". . . . . . D5 - - - . . . . . . F#5 - - .",
    ". . . . . . . . . . . . G#5 - - - - - - -",
];
const DROPS = [
    ". . . . . . . . . . . . . . . . . . . .",
    "C#7 . . . . . . . . . . . . . . . E7 . . .",
    ". . . . . . . . . . . . . . . . . . . .",
    ". . . . . . B6 . . . . . . . . . . . . .",
];
const HIGH_BOUNCE = [
    "A4 . C#5 . . . E5 . . . . . F#5 . E5 . C#5 . . .",
    "A4 . C#5 . . . E5 . . . . . A5 . . . . . . .",
    "D5 . F#5 . . . A5 . . . . . F#5 . D5 . A4 . . .",
    "B4 . E5 . . . G#5 . . . . . . . . . . . . .",
];

export const SKY_GARDEN_SONG: Song = {
    ...AIRY_SOUND,
    file: "musicWorld3",
    beatsPerMinute: 138,
    seed: 20261503,
    metre: FIVE_FOUR,
    tracks: {
        bands: {voice: RUBBER_BAND, level: -5, room: 0.1, pan: -0.25, looseSeconds: 0.006},
        high: {voice: RUBBER_BAND, level: -8, room: 0.18, pan: 0.4, looseSeconds: 0.006},
        low: {voice: BLOWN_BOTTLE, level: -7.5, room: 0.35, pan: -0.4, looseSeconds: 0.01},
        top: {voice: BLOWN_BOTTLE, level: -9.5, room: 0.4, pan: 0.45, looseSeconds: 0.01},
        drops: {voice: GLASS_BAR, level: -15, room: 0.6, echo: 0.3},
    },
    sections: [
        {chords: ["A", "A", "D", "E"], parts: [melody("bands", BOUNCE), melody("low", BOTTLES_LOW)]},
        {chords: ["A", "A", "D", "E"], parts: [melody("bands", BOUNCE), melody("low", BOTTLES_LOW), melody("top", BOTTLES_HIGH), melody("drops", DROPS)]},
        {chords: ["A", "A", "D", "E"], parts: [melody("bands", BOUNCE), melody("high", HIGH_BOUNCE), melody("drops", DROPS)]},
        {chords: ["A", "A", "D", "E"], parts: [melody("high", HIGH_BOUNCE, {decibels: -2}), melody("low", BOTTLES_LOW), melody("top", BOTTLES_HIGH)]},
    ],
};
