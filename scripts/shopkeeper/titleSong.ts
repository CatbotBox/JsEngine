import {FIDDLE, FOLK_BASS, FOLK_CLARINET, FOLK_LUTE} from "../audio/instruments/folk";
import type {Song} from "../audio/songMaster";
import {arpeggio, bass, drums, melody} from "../audio/songParts";
import type {DrumBeat} from "../audio/songParts";
import {OCTAVE_DOWN, PARLOUR_SOUND, WALTZ_TIME} from "./parlour";
import type {ShopDrums} from "./shopDrums";

const EVENING_AIR = [
    "F#4 - - - A4 - - - D5 - - -",
    "C#5 - - - - - B4 - A4 - - -",
    "B4 - - - D5 - - - G5 - - -",
    "F#5 - - - - - E5 - D5 - - -",
    "E5 - - - F#5 - - - G5 - - -",
    "F#5 - - - D5 - - - B4 - - -",
    "A4 - - - C#5 - - - E5 - - -",
    "D5 - - - - - - - . . . .",
];
const ANSWER = [
    ". . . . . . . . F#4 - A4 -",
    "C#5 - - - - - - - . . . .",
    ". . . . . . . . B4 - D5 -",
    "A4 - - - - - - - . . . .",
    ". . . . . . . . B4 - E5 -",
    "D5 - - - - - - - . . . .",
    "C#5 - - - - - - - G4 - - -",
    "F#4 - - - - - - - . . . .",
];
const PICKING = "0-2-4-3-2-1-";
const SLOW_ROOTS = "r-----------";
const HEARTH_TAPS: DrumBeat = {palm: "g...........", finger: "........g..."};
const CHORDS = ["D", "A", "G", "D", "Em", "Bm", "A7", "D"];

export function titleSong(shopDrums: ShopDrums): Song {
    return {
        ...PARLOUR_SOUND,
        file: "musicTitle",
        beatsPerMinute: 88,
        seed: 20261601,
        metre: WALTZ_TIME,
        tracks: {
            lute: {voice: FOLK_LUTE, level: -5, room: 0.26, pan: 0.25, looseSeconds: 0.012},
            fiddle: {voice: FIDDLE, level: -4, room: 0.3, pan: -0.2, looseSeconds: 0.014, lowCutHz: 190},
            clarinet: {voice: FOLK_CLARINET, level: -8, room: 0.3, pan: 0.1, looseSeconds: 0.014},
            bass: {voice: FOLK_BASS, level: -10, room: 0.12, looseSeconds: 0.01},
        },
        kit: shopDrums,
        drumLevel: -16,
        drumRoom: 0.25,
        sections: [
            {chords: CHORDS, parts: [melody("fiddle", EVENING_AIR), arpeggio("lute", PICKING, {transposeSemitones: OCTAVE_DOWN}), bass("bass", SLOW_ROOTS, {transposeSemitones: OCTAVE_DOWN})]},
            {
                chords: CHORDS,
                parts: [
                    melody("clarinet", EVENING_AIR, {decibels: 3}), melody("fiddle", ANSWER, {decibels: -5}), arpeggio("lute", PICKING, {transposeSemitones: OCTAVE_DOWN}),
                    bass("bass", SLOW_ROOTS, {transposeSemitones: OCTAVE_DOWN}), drums([HEARTH_TAPS]),
                ],
            },
        ],
        loudness: -19.5,
    };
}
