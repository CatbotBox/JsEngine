import {CRYSTAL_BELL} from "../audio/instruments/machines";
import {CHIP_LEAD, CHIP_PLUCK, DRIVEN_BASS, SAW_PAD, STRINGS} from "../audio/instruments/synths";
import {ELECTRONIC_KIT} from "../audio/kits/electronicKit";
import {arpeggio, bass, drums, harmonised, melody, pad, times, withLanes} from "../audio/songParts";
import type {DrumBeat} from "../audio/songParts";
import type {Song} from "../audio/songMaster";
import {BREAK_ARP, BUILD, DRIVE_BASS, GALLOP_BASS, GLUE, HANGAR, PUMP, ROLL} from "./songPieces";

const PHRASE_BARS = 4;
const BEAT: DrumBeat = {kick: "X...X...X...X...", snare: "....x.......x...", clap: "....g.......g...", hat: "..x.g.x.g.x.g...", openHat: "..............x."};
const CRASH_BEAT: DrumBeat = withLanes(BEAT, {crash: "x..............."});
const TURN: DrumBeat = {kick: "X...X...X...X..x", snare: "....x.......x.g.", clap: "....g.......g...", hat: "..x.g.x.g.x.g...", highTom: "..............x.", lowTom: "...............x"};
const FILL: DrumBeat = {kick: "X...X...X...X...", snare: "....x.....x.4567", hat: "..x...x...x.....", highTom: "........x.......", lowTom: ".........x......"};
const HALF_BEAT: DrumBeat = {kick: "X.........x.....", snare: "........x.......", clap: "........x.......", ride: "x.g.x.g.x.g.x.g."};
const RIDE_BEAT: DrumBeat = {kick: "X...X...X...X.x.", snare: "....X.......X..g", clap: "....x.......x...", ride: "x.x.x.x.x.x.x.x.", hat: "g.xgg.xgg.xgg.xg"};
const RIDE_CRASH: DrumBeat = withLanes(RIDE_BEAT, {crash: "X..............."});
const GROOVE = [CRASH_BEAT, BEAT, BEAT, TURN, BEAT, BEAT, BEAT, FILL];

const QUARTER_BASS = "r---r---r---o---";
const DRIVE_ARP = "0234023402340234";

const GAMEPLAY_LEAD_A = [
    "A4 - - C5 - - E5 - D5 - C5 - B4 - C5 -",
    "A4 - - - - - . . F4 - G4 - A4 - C5 -",
    "E5 - - G5 - - E5 - D5 - C5 - D5 - E5 -",
    "D5 - - - - - - - B4 - - - G4 - - -",
    "A4 - - C5 - - E5 - A5 - G5 - E5 - C5 -",
    "F5 - - - E5 - - - C5 - - - A4 - - -",
    "B4 - - D5 - - G5 - F5 - - - D5 - B4 -",
    "G#4 - - B4 - - E5 - - - - - . . . .",
];
const GAMEPLAY_LEAD_B = [
    "C6 - - - - - - - A5 - - - F5 - - -",
    "D6 - - - - - - - B5 - - - G5 - - -",
    "B5 - - - - - G5 - E5 - - - G5 - B5 -",
    "C6 - - - - - - - - - - - . . . .",
    "A5 - - C6 - - A5 - F5 - - - A5 - C6 -",
    "B5 - - D6 - - B5 - G5 - - - B5 - D6 -",
    "E6 - - - - - - - D6 - - - B5 - - -",
    "G#5 - - - - - - - . . . . . . . .",
];
const GAMEPLAY_LEAD_C = [
    ...GAMEPLAY_LEAD_A.slice(0, PHRASE_BARS),
    "E5 - - A5 - - C6 - B5 - A5 - G5 - A5 -",
    "F5 - - - A5 - - - C6 - - - A5 - - -",
    "G5 - - B5 - - D6 - - - B5 - G5 - D5 -",
    "E5 - - G#5 - - B5 - E6 - - - . . . .",
];
const GAMEPLAY_HOOK = [
    ". . . . . . . . E5 - - D5 - - C5 -",
    ". . . . . . . . C5 - - A4 - - C5 -",
    ". . . . . . . . G5 - - E5 - - D5 -",
    ". . . . . . . . D5 - - B4 - - G4 -",
];
const GAMEPLAY_COUNTER = [
    "E4 - - - - - - - A4 - - - - - - -",
    "F4 - - - - - - - C5 - - - - - - -",
    "E4 - - - - - - - G4 - - - - - - -",
    "D4 - - - - - - - G4 - - - B4 - - -",
    "C5 - - - - - - - E5 - - - - - - -",
    "A4 - - - - - - - F5 - - - - - - -",
    "B4 - - - - - - - G5 - - - - - - -",
    "G#4 - - - - - - - B4 - - - D5 - - -",
];

export const GAMEPLAY_SONG: Song = {
    file: "musicGameplay",
    beatsPerMinute: 128,
    seed: 20261205,
    tracks: {
        lead: {voice: CHIP_LEAD, level: -3.3, room: 0.18, echo: 0.22, lowCutHz: 200},
        second: {voice: CHIP_LEAD, level: -12, room: 0.25, echo: 0.2, pan: -0.45, lowCutHz: 200},
        hook: {voice: CRYSTAL_BELL, level: -12, room: 0.4, echo: 0.4, pan: 0.35},
        arp: {voice: CHIP_PLUCK, level: -12.5, room: 0.15, echo: 0.25, pan: 0.25, duck: {depth: 0.25, recoverSeconds: 0.08}, lowCutHz: 260},
        strings: {voice: STRINGS, level: -12.5, room: 0.35, pan: -0.2, duck: PUMP, lowCutHz: 200},
        pad: {voice: SAW_PAD, level: -11, room: 0.25, duck: PUMP, lowCutHz: 180},
        bass: {voice: DRIVEN_BASS, level: -6, duck: {depth: 0.6, recoverSeconds: 0.05}},
    },
    kit: ELECTRONIC_KIT,
    drumLevel: -4,
    drumRoom: 0.1,
    sections: [
        {chords: ["Am", "F", "C", "G", "Am", "F", "C", "G"], parts: [melody("hook", GAMEPLAY_HOOK), pad("pad", {decibels: -3}), bass("bass", DRIVE_BASS), arpeggio("arp", DRIVE_ARP), drums(GROOVE)]},
        {chords: ["Am7", "F", "C", "G", "Am7", "Fmaj7", "G", "E7"], parts: [melody("lead", GAMEPLAY_LEAD_A), pad("pad"), bass("bass", [DRIVE_BASS, DRIVE_BASS, DRIVE_BASS, "r-o-r-o-r-f-o-f-"]), arpeggio("arp", DRIVE_ARP),
            drums(GROOVE)]},
        {chords: ["Fmaj7", "G", "Em7", "Am", "Fmaj7", "G", "E", "E7"], parts: [melody("lead", GAMEPLAY_LEAD_B, {decibels: -1}), melody("strings", GAMEPLAY_COUNTER), pad("pad", {decibels: 2}), bass("bass", QUARTER_BASS),
            arpeggio("arp", BREAK_ARP), arpeggio("hook", "....3...4...5...", {decibels: -3}), drums([withLanes(HALF_BEAT, {crash: "x..............."}), ...times(5, HALF_BEAT), BUILD, ROLL])]},
        {chords: ["Am7", "F", "C", "G", "Am7", "Fmaj7", "G", "E7"], parts: [melody("lead", GAMEPLAY_LEAD_C), harmonised("second", GAMEPLAY_LEAD_C), melody("strings", GAMEPLAY_COUNTER, {decibels: -2}), pad("pad", {decibels: 1}), bass("bass", GALLOP_BASS),
            arpeggio("arp", DRIVE_ARP), drums([RIDE_CRASH, RIDE_BEAT, RIDE_BEAT, TURN, RIDE_CRASH, RIDE_BEAT, RIDE_BEAT, FILL])]},
    ],
    echo: {delaySteps: 3, feedback: 0.35, dampingHz: 4200},
    room: HANGAR,
    glue: GLUE,
    loudness: -16.5,
};
