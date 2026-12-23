import {BLOWN_BOTTLE, GLASS_BAR, GLASS_TUBE, WOOD_BAR} from "../audio/instruments/glassAndWood";
import {groupedMetre} from "../audio/metre";
import type {Song} from "../audio/songMaster";
import {melody} from "../audio/songParts";
import {AIRY_SOUND} from "./openAir";

const STEPS_PER_BEAT = 4;
const FIVE_FOUR = groupedMetre(STEPS_PER_BEAT, [4, 4, 4, 4, 4]);

const TUBES = [
    "B4 - - - - - - - E5 - - - G#5 - - - - - - -",
    ". . . . . . . . . . . . F#5 - - - - - - -",
    "C#5 - - - - - - - G#5 - - - E5 - - - - - - -",
    ". . . . . . . . B4 - - - - - - - - - - -",
];
const GLINTS = [
    ". . . . . . . . . . . . . . . . B6 - - -",
    "E7 - - - - - - - . . . . . . . . . . . .",
    ". . . . . . . . . . . . . . . . G#6 - - -",
    ". . . . D#7 - - - . . . . . . . . . . . .",
];
const FAR_WOOD = [
    ". . . . . . . . . . . . . . . . . . . .",
    ". . . . . . . . . . . . . . . . E5 . B5 .",
    ". . . . . . . . . . . . . . . . . . . .",
    ". . . . . . . . . . . . F#5 . . . B5 . . .",
];
const BREATH = [
    "E4 - - - - - - - - - - - - - - - . . . .",
    "B4 - - - - - - - - - - - . . . . . . . .",
    "C#4 - - - - - - - - - - - - - - - . . . .",
    "F#4 - - - - - - - - - - - . . . . . . . .",
];

export const TITLE_SONG: Song = {
    ...AIRY_SOUND,
    file: "musicTitle",
    beatsPerMinute: 66,
    seed: 20261501,
    metre: FIVE_FOUR,
    tracks: {
        tubes: {voice: GLASS_TUBE, level: -4, room: 0.45, looseSeconds: 0.01},
        glints: {voice: GLASS_BAR, level: -12, room: 0.6, echo: 0.3, pan: 0.45, looseSeconds: 0.01},
        wood: {voice: WOOD_BAR, level: -13, room: 0.35, echo: 0.3, pan: -0.5, looseSeconds: 0.008},
        breath: {voice: BLOWN_BOTTLE, level: -10, room: 0.5, pan: -0.15},
    },
    sections: [
        {chords: ["E", "E", "C#m", "B"], parts: [melody("tubes", TUBES), melody("glints", GLINTS), melody("breath", BREATH, {decibels: -4})]},
        {chords: ["E", "E", "C#m", "B"], parts: [melody("tubes", TUBES), melody("glints", GLINTS), melody("wood", FAR_WOOD), melody("breath", BREATH)]},
    ],
    loudness: -20,
};
