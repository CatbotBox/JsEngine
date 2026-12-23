import {COLD_SIGNAL, DATA_PULSE} from "../audio/instruments/machines";
import {DRIVEN_BASS, SAW_PAD} from "../audio/instruments/synths";
import {BROKEN_KIT} from "../audio/kits/brokenKit";
import {arpeggio, bass, drums, melody, pad} from "../audio/songParts";
import type {DrumBeat} from "../audio/songParts";
import type {Song} from "../audio/songMaster";
import {GLUE} from "./songPieces";

const LOW_PAD_MIDI = 50;
const DEEP_SPACE = {decaySeconds: 3.4, size: 1.5, dampingHz: 3600, lowCutHz: 200, preDelaySeconds: 0.03};

const REACTOR: DrumBeat = {kick: "X..g............", crackle: "......g...g..g.."};
const REACTOR_WAKES: DrumBeat = {kick: "X..g......x.....", crackle: "..g...g.g.g..gg.", zap: "............g..."};
const ENGINES: DrumBeat = {kick: "X..g..x...x.....", crunch: "........X.......", crackle: "g.gg..g.g.gg..g.", hat: "....g.......g..."};
const ENGINES_TURN: DrumBeat = {kick: "X..g..x...x...x.", crunch: "........X....x.X", crackle: "gggg..gggg.g.ggg", zap: "..............x."};

const IDLE_BASS = "r-----------....";
const RUNNING_BASS = "r-....r-..r-....";
const IDLE_DATA = "0...3...2.....4.";
const RUNNING_DATA = "0.3.2.4.0.3.5.4.";

const DISTANT_CALL = [
    "A4 - - - - - C5 - E5 - - - - - - -",
    ". . . . . . . . . . . . . . . .",
    "E5 - - - - - D5 - B4 - - - - - - -",
    ". . . . . . . . . . . . . . . .",
];
const NEARER_CALL = [
    "A5 - - - - - G5 - E5 - - - - - - -",
    ". . . . C5 - - - D5 - - - E5 - - -",
    "F5 - - - - - E5 - C5 - - - - - - -",
    ". . . . B4 - - - G#4 - - - - - - -",
];

export const TITLE_SONG: Song = {
    file: "musicTitle",
    beatsPerMinute: 84,
    seed: 20261401,
    tracks: {
        call: {voice: COLD_SIGNAL, level: -5, room: 0.55, echo: 0.4},
        data: {voice: DATA_PULSE, level: -10, room: 0.15, echo: 0.45, pan: 0.3, lowCutHz: 240},
        hull: {voice: SAW_PAD, level: -8, room: 0.45, lowCutHz: 70},
        bass: {voice: DRIVEN_BASS, level: -6, room: 0.05},
    },
    kit: BROKEN_KIT,
    drumLevel: -9,
    drumRoom: 0.2,
    sections: [
        {chords: ["Am", "Am", "Fmaj7", "Fmaj7"], parts: [pad("hull", {centreMidi: LOW_PAD_MIDI}), bass("bass", IDLE_BASS), arpeggio("data", IDLE_DATA), drums([REACTOR])]},
        {chords: ["Am", "Am", "Em", "Em"], parts: [melody("call", DISTANT_CALL), pad("hull", {centreMidi: LOW_PAD_MIDI}), bass("bass", IDLE_BASS), arpeggio("data", IDLE_DATA), drums([REACTOR, REACTOR_WAKES])]},
        {chords: ["Am", "Dm", "Fmaj7", "E"], parts: [melody("call", NEARER_CALL), pad("hull", {centreMidi: LOW_PAD_MIDI}), bass("bass", RUNNING_BASS), arpeggio("data", RUNNING_DATA), drums([ENGINES, ENGINES, ENGINES, ENGINES_TURN])]},
        {chords: ["Am", "Am", "Dm", "E"], parts: [pad("hull", {centreMidi: LOW_PAD_MIDI, decibels: 2}), bass("bass", RUNNING_BASS), arpeggio("data", RUNNING_DATA), drums([ENGINES, REACTOR_WAKES, ENGINES, REACTOR])]},
    ],
    echo: {delaySteps: 3, feedback: 0.55, dampingHz: 3200},
    room: DEEP_SPACE,
    glue: GLUE,
    loudness: -18.5,
};
