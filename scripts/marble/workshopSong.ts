import {BLOWN_BOTTLE, GLASS_BAR, WOOD_BAR} from "../audio/instruments/glassAndWood";
import {groupedMetre} from "../audio/metre";
import type {Song} from "../audio/songMaster";
import {melody} from "../audio/songParts";
import {AIRY_SOUND} from "./openAir";

const STEPS_PER_BEAT = 4;
const SEVEN_EIGHT = groupedMetre(STEPS_PER_BEAT, [4, 4, 6]);

const NO_NOTES = ". . . . . . . . . . . . . .";
const LEFT_BARS = [
    "E5 . . . B5 . . . E5 . F#5 . . .",
    "E5 . . . B5 . . . E5 . F#5 . . .",
    "E5 . . . B5 . . . C#6 . B5 . . .",
    NO_NOTES,
];
const RIGHT_BARS = [
    NO_NOTES,
    ". . G#5 . . . C#6 . . . . . G#5 .",
    ". . G#5 . . . C#6 . . . . . D#6 .",
    NO_NOTES,
];
const LEFT_CLIMB = [
    "C#5 . . . G#5 . . . C#5 . E5 . . .",
    "C#5 . . . G#5 . . . B5 . G#5 . . .",
    "A4 . . . E5 . . . A4 . B4 . . .",
    "F#5 . . . . . . . . . . . . .",
];
const RIGHT_CLIMB = [
    ". . E5 . . . B5 . . . . . E5 .",
    ". . E5 . . . D#6 . . . . . B5 .",
    ". . C#5 . . . G#5 . . . . . D#5 .",
    ". . . . . . C#6 . . . . . . .",
];
const GLASS_FIRST = [NO_NOTES, NO_NOTES, NO_NOTES, "B6 - - - - - - - F#6 - - - - -"];
const GLASS_CLIMB = [
    "G#6 - - - - - - - . . . . . .",
    ". . . . . . . . B6 - - - - -",
    "E6 - - - - - - - . . . . . .",
    "D#7 - - - - - - - - - - - - -",
];
const GLASS_LAST = [
    "G#6 - - - - - - - B6 - - - - -",
    ". . . . . . . . . . . . . .",
    "E7 - - - - - - - D#7 - - - - -",
    ". . . . . . . . B6 - - - - -",
];
const BREATH = [
    "E4 - - - - - - - - - - - . .",
    NO_NOTES,
    "C#4 - - - - - - - - - - - . .",
    "B4 - - - - - - - - - - - . .",
];
const GLASS_ALONE = [
    "E6 - - - B5 - - - G#6 - - - - -",
    ". . . . . . . . . . . . . .",
    "F#6 - - - C#6 - - - B6 - - - - -",
    ". . . . . . . . E7 - - - - -",
];
const LONE_STEPS = [
    "E4 . . . . . . . B4 . . . . .",
    "E4 . . . . . . . . . . . . .",
    "C#4 . . . . . . . A4 . . . . .",
    "B4 . . . . . . . . . F#5 . . .",
];

export const WORKSHOP_SONG: Song = {
    ...AIRY_SOUND,
    file: "musicPlay",
    beatsPerMinute: 92,
    seed: 20261302,
    metre: SEVEN_EIGHT,
    tracks: {
        left: {voice: WOOD_BAR, level: -5, room: 0.16, pan: -0.55, looseSeconds: 0.004},
        right: {voice: WOOD_BAR, level: -6.5, room: 0.16, pan: 0.55, looseSeconds: 0.004},
        glass: {voice: GLASS_BAR, level: -6, room: 0.5, echo: 0.2, looseSeconds: 0.006},
        breath: {voice: BLOWN_BOTTLE, level: -13, room: 0.5, pan: 0.1},
    },
    sections: [
        {chords: ["E", "E", "E", "E"], parts: [melody("left", LEFT_BARS), melody("right", RIGHT_BARS), melody("glass", GLASS_FIRST)]},
        {chords: ["C#m", "C#m", "A", "B"], parts: [melody("left", LEFT_CLIMB), melody("right", RIGHT_CLIMB), melody("glass", GLASS_CLIMB), melody("breath", BREATH)]},
        {chords: ["E", "E", "A", "B"], parts: [melody("left", LONE_STEPS), melody("glass", GLASS_ALONE)]},
        {chords: ["C#m", "C#m", "A", "B"], parts: [melody("left", LEFT_CLIMB), melody("right", RIGHT_CLIMB), melody("glass", GLASS_LAST), melody("breath", BREATH)]},
        {chords: ["E", "E", "E", "E"], parts: [melody("left", LEFT_BARS), melody("right", RIGHT_BARS), melody("glass", GLASS_LAST), melody("breath", BREATH, {decibels: -3})]},
    ],
};
