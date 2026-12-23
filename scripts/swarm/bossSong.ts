import {BROKEN_LEAD, COLD_SIGNAL} from "../audio/instruments/machines";
import {CHIP_PLUCK, DRIVEN_BASS, HARD_LEAD, SAW_PAD} from "../audio/instruments/synths";
import {BROKEN_KIT} from "../audio/kits/brokenKit";
import {arpeggio, bass, chords, drums, harmonised, melody, pad, withLanes} from "../audio/songParts";
import type {DrumBeat} from "../audio/songParts";
import type {Song} from "../audio/songMaster";
import {BREAK_ARP, BUILD, GALLOP_BASS, GLUE, HANGAR, PUMP, ROLL} from "./songPieces";

const OCTAVE_SEMITONES = 12;
const BOSS_BEAT: DrumBeat = {kick: "X..x..x.X..x..x.", snare: "....X.......X...", clap: "....x.......x...", hat: "x.g.x.g.x.g.x.g.", lowTom: "..............g.", crunch: "....X.......X...", crackle: "..g..gg...g..g.g"};
const BOSS_CRASH: DrumBeat = withLanes(BOSS_BEAT, {crash: "X..............."});
const BOSS_FILL: DrumBeat = {kick: "X..x..x.x.......", snare: "....X...x.456789", hat: "x.g.x.g.........", highTom: "........x.x.....", lowTom: ".........x.x...."};
const BOSS_HUSH: DrumBeat = {kick: "X.........x.....", snare: "........X.......", lowTom: "...g..g.....g.gg", ride: "x...x...x...x...", zap: "......g.......g.", crackle: "g.gg.g.gg.gg.g.g"};
const BOSS_GROOVE = [BOSS_CRASH, BOSS_BEAT, BOSS_BEAT, BOSS_FILL];
const STAB = "x..x..x.........";
const PUMP_BASS = "rorororororororo";
const HALF_BASS = "r-------r-------";
const BOSS_ARP = "0213021302130213";

const BOSS_RIFF_A = [
    "A4 . A4 C5 . A4 E5 - D5 - C5 - B4 - C5 -",
    "Bb4 . Bb4 D5 . Bb4 F5 - E5 - D5 - C5 - D5 -",
    "A4 . A4 C5 . A4 E5 - A5 - G5 - E5 - C5 -",
    "B4 - - - G#4 - - - E5 - - - F5 - E5 -",
];
const BOSS_RIFF_B = [
    "D5 - - - F5 - - - A5 - - - G5 - F5 -",
    "F5 - - - D5 - - - Bb4 - - - C5 - D5 -",
    "E5 - - - G#5 - - - B5 - - - A5 - G#5 -",
    "E5 - F5 - E5 - D5 - C5 - B4 - G#4 - B4 -",
];
const BOSS_ALARM = [
    "E5 - - - F5 - - - E5 - - - F5 - - -",
    "E5 - - - F5 - - - E5 - - - F5 - - -",
    "F5 - - - G5 - - - F5 - - - G5 - - -",
    "F5 - - - G5 - - - A5 - - - Bb5 - - -",
];
const BOSS_SOAR = [
    "D5 - - - - - - - F5 - - - - - - -",
    "F5 - - - - - - - D5 - - - - - - -",
    "E5 - - - - - - - G#5 - - - - - - -",
    "B5 - - - - - - - G#5 - - - D5 - - -",
];

export const BOSS_SONG: Song = {
    file: "musicBoss",
    beatsPerMinute: 150,
    seed: 20261206,
    tracks: {
        lead: {voice: BROKEN_LEAD, level: -3.5, room: 0.15, echo: 0.15, lowCutHz: 200},
        second: {voice: BROKEN_LEAD, level: -11, room: 0.2, echo: 0.15, pan: 0.4, lowCutHz: 200},
        alarm: {voice: COLD_SIGNAL, level: -11, room: 0.4, pan: -0.2, lowCutHz: 250},
        stabs: {voice: HARD_LEAD, level: -12, room: 0.3, pan: -0.3, lowCutHz: 220},
        arp: {voice: CHIP_PLUCK, level: -12, room: 0.12, echo: 0.2, pan: 0.3, lowCutHz: 260},
        pad: {voice: SAW_PAD, level: -12, room: 0.25, duck: PUMP, lowCutHz: 180},
        bass: {voice: DRIVEN_BASS, level: -5.5, duck: {depth: 0.5, recoverSeconds: 0.04}},
    },
    kit: BROKEN_KIT,
    drumLevel: -3.5,
    drumRoom: 0.12,
    sections: [
        {chords: ["Am", "Bb", "Am", "E"], parts: [chords("stabs", [STAB, STAB, STAB, "x..x..x.x.x.x.x."]), bass("bass", GALLOP_BASS), arpeggio("arp", BOSS_ARP), drums(BOSS_GROOVE)]},
        {chords: ["Am", "Bb", "Am", "E7"], parts: [melody("lead", BOSS_RIFF_A), chords("stabs", STAB, {decibels: -3}), bass("bass", GALLOP_BASS), arpeggio("arp", BOSS_ARP), drums(BOSS_GROOVE)]},
        {chords: ["Dm", "Bb", "E", "E7"], parts: [melody("lead", BOSS_RIFF_B), pad("pad"), bass("bass", PUMP_BASS), arpeggio("arp", BOSS_ARP), drums(BOSS_GROOVE)]},
        {chords: ["Am", "Am", "Bb", "Bb"], parts: [melody("alarm", BOSS_ALARM), pad("pad", {decibels: 2}), bass("bass", HALF_BASS), arpeggio("arp", BREAK_ARP), drums([BOSS_HUSH, BOSS_HUSH, BUILD, ROLL])]},
        {chords: ["Am", "Bb", "Am", "E7"], parts: [melody("lead", BOSS_RIFF_A, {transposeSemitones: OCTAVE_SEMITONES, decibels: -2}), melody("second", BOSS_RIFF_A), chords("stabs", STAB), pad("pad"), bass("bass", GALLOP_BASS), arpeggio("arp", BOSS_ARP),
            drums(BOSS_GROOVE)]},
        {chords: ["Dm", "Bb", "E", "E7"], parts: [melody("lead", BOSS_RIFF_B), harmonised("second", BOSS_RIFF_B), melody("alarm", BOSS_SOAR, {decibels: -2}), pad("pad", {decibels: 1}), bass("bass", PUMP_BASS), arpeggio("arp", BOSS_ARP),
            drums([BOSS_CRASH, BOSS_BEAT, BOSS_CRASH, BOSS_FILL])]},
    ],
    echo: {delaySteps: 3, feedback: 0.3, dampingHz: 4500},
    room: HANGAR,
    glue: GLUE,
    loudness: -16,
};
