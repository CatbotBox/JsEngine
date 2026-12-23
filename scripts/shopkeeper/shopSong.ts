import {FIDDLE, FOLK_BASS, FOLK_CLARINET, FOLK_LUTE} from "../audio/instruments/folk";
import type {Song} from "../audio/songMaster";
import {bass, chords, drums, harmonised, melody} from "../audio/songParts";
import type {DrumBeat} from "../audio/songParts";
import type {ShopDrums} from "./shopDrums";
import {LUTE_CENTRE_MIDI, OCTAVE_DOWN, PARLOUR_SOUND, STRUM_SECONDS, WALTZ_TIME} from "./parlour";

const PULSE: DrumBeat = {palm: "x...........", finger: "....x...x...", jingle: "........g..."};
const PULSE_TURN: DrumBeat = {palm: "x...........", finger: "....x...x.x.", jingle: "........x...", foot: "x..........."};
const LIFT: DrumBeat = {palm: "X...........", finger: "....x.g.x.g.", jingle: "....x...x...", foot: "x..........."};
const LIFT_TURN: DrumBeat = {palm: "X.......x...", finger: "....x.x...x.", jingle: "....x...x.x.", foot: "x..........."};

const CLARINET_TUNE = [
    "F#5 - - - A5 - - - F#5 - - -",
    "D5 - - - - - E5 - F#5 - - -",
    "G5 - - - B5 - - - A5 - G5 -",
    "F#5 - - - D5 - - - - - . .",
    "E5 - - - F#5 - G5 - B5 - - -",
    "A5 - - - G5 - E5 - C#5 - - -",
    "D5 - - - F#5 - E5 - D5 - - -",
    "E5 - - - - - - - . . . .",
];
const FIDDLE_TUNE = [
    "B5 - - - - - C#6 - D6 - - -",
    "B5 - - - G5 - - - B5 - - -",
    "A5 - - - - - F#5 - D5 - - -",
    "E5 - - - - - - - A4 - C#5 -",
    "B5 - - - D6 - - - B5 - G5 -",
    "A5 - - - F#5 - - - D5 - - -",
    "E5 - - - G5 - F#5 - E5 - C#5 -",
    "D5 - - - - - - - . . . .",
];
const CLARINET_BELOW = [
    "F#4 - - - - - - - - - - -",
    "G4 - - - - - - - - - - -",
    "F#4 - - - - - - - A4 - - -",
    "C#5 - - - - - - - . . . .",
    "G4 - - - - - - - B4 - - -",
    "A4 - - - - - - - F#4 - - -",
    "G4 - - - - - - - - - - -",
    "F#4 - - - - - - - . . . .",
];
const LUTE_TUNE = [
    "D5 - F#5 - A5 - - - F#5 - D5 -",
    "B4 - D5 - G5 - - - D5 - B4 -",
    "E5 - G5 - B5 - A5 - G5 - E5 -",
    "C#5 - E5 - A5 - - - . . . .",
    "F#5 - A5 - D6 - - - A5 - F#5 -",
    "G5 - B5 - D6 - B5 - G5 - D5 -",
    "E5 - C#5 - A4 - C#5 - E5 - G5 -",
    "F#5 - - - D5 - - - - - . .",
];
const DANCE_TUNE = [
    "D6 - C#6 B5 A5 - F#5 - A5 - D6 -",
    "B5 - A5 G5 D5 - G5 - B5 - - -",
    "A5 - G5 F#5 E5 - C#5 - E5 - A5 -",
    "F#5 - - - A5 - D6 - - - . .",
    "B5 - C#6 D6 B5 - G5 - B5 - D6 -",
    "A5 - B5 A5 F#5 - D5 - F#5 - A5 -",
    "G5 - F#5 E5 C#5 - E5 - G5 - E5 -",
    "D5 - - - F#5 - D5 - - - . .",
];
const STRUM = "....x---x---";
const DANCE_STRUM = "x-..x-x-x-..";
const ROOTS = "r-------....";
const WALKING = "r-------f---";
const DANCE_ROOTS = "r---....f---";
const FOOT_TAPS: DrumBeat = {foot: "x.......g..."};
const DANCE: DrumBeat = {palm: "X.......x...", finger: "..g.x.g.x.x.", jingle: "x...x...x...", foot: "x..........."};
const DANCE_TURN: DrumBeat = {palm: "X.......X...", finger: "..x.x.x.....", jingle: "x...x...xxx.", foot: "x.......x..."};
const STRUMMED = {centreMidi: LUTE_CENTRE_MIDI, strumSeconds: STRUM_SECONDS};
const LOW = {transposeSemitones: OCTAVE_DOWN};

export function shopSong(shopDrums: ShopDrums): Song {
    return {
        ...PARLOUR_SOUND,
        file: "musicShop",
        beatsPerMinute: 126,
        seed: 20261303,
        metre: WALTZ_TIME,
        tracks: {
            lute: {voice: FOLK_LUTE, level: -5.5, room: 0.22, pan: 0.3, looseSeconds: 0.008},
            tune: {voice: FOLK_LUTE, level: -5, room: 0.24, pan: 0.05, looseSeconds: 0.01},
            fiddle: {voice: FIDDLE, level: -3.5, room: 0.26, pan: -0.25, looseSeconds: 0.012, lowCutHz: 190},
            clarinet: {voice: FOLK_CLARINET, level: -6, room: 0.24, pan: 0.12, looseSeconds: 0.012},
            bass: {voice: FOLK_BASS, level: -10, room: 0.1, looseSeconds: 0.008},
        },
        kit: shopDrums,
        drumLevel: -11,
        drumRoom: 0.2,
        sections: [
            {chords: ["D", "A"], parts: [chords("lute", STRUM, STRUMMED), bass("bass", ROOTS, LOW), drums([PULSE])]},
            {
                chords: ["D", "D", "G", "D", "Em", "A", "D", "A"],
                parts: [melody("clarinet", CLARINET_TUNE), chords("lute", STRUM, STRUMMED), bass("bass", ROOTS, LOW), drums([PULSE, PULSE, PULSE, PULSE_TURN])],
            },
            {
                chords: ["Bm", "G", "D", "A", "G", "D", "A7", "D"],
                parts: [
                    melody("fiddle", FIDDLE_TUNE), melody("clarinet", CLARINET_BELOW, {decibels: -6}), chords("lute", STRUM, STRUMMED), bass("bass", WALKING, LOW), drums([LIFT, LIFT, LIFT, LIFT_TURN]),
                ],
            },
            {chords: ["D", "G", "Em", "A", "D", "G", "A7", "D"], parts: [melody("tune", LUTE_TUNE), bass("bass", ROOTS, LOW), drums([FOOT_TAPS])]},
            {
                chords: ["D", "G", "A", "D", "G", "D", "A7", "D"],
                parts: [
                    melody("fiddle", DANCE_TUNE), harmonised("clarinet", DANCE_TUNE, {decibels: -3}), chords("lute", DANCE_STRUM, STRUMMED), bass("bass", DANCE_ROOTS, LOW), drums([DANCE, DANCE, DANCE, DANCE_TURN]),
                ],
            },
        ],
        loudness: -18.5,
    };
}
