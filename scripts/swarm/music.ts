import type * as FileSystem from "fs";
import {pulseOscillator, sawOscillator, triangleOscillator} from "../audio/chipSynth";
import type {Instrument} from "../audio/chipSynth";
import {NO_DRUMS, PLAIN_INSTRUMENT, repeated, writeSongs} from "../audio/chipSong";
import type {DrumBar, Song} from "../audio/chipSong";

const SOUNDS_DIRECTORY = "demo/swarm/sounds";
const OCTAVE_SEMITONES = 12;
const SQUARE_DUTY = 0.5;
const QUARTER_DUTY = 0.25;
const EIGHTH_DUTY = 0.125;
const PHRASE_BARS = 4;
const GROOVE_BARS = 6;

const BELL_LEAD: Instrument = {...PLAIN_INSTRUMENT, oscillator: triangleOscillator, attackSeconds: 0.01, decaySeconds: 0.6, sustainLevel: 0.35, releaseSeconds: 0.4, cutoffHz: 5000,
    vibratoSemitones: 0.12, vibratoHz: 5, vibratoDelaySeconds: 0.3};
const SOFT_ARP: Instrument = {...PLAIN_INSTRUMENT, oscillator: pulseOscillator(QUARTER_DUTY), attackSeconds: 0.004, decaySeconds: 0.15, sustainLevel: 0.1, releaseSeconds: 0.15, cutoffHz: 2600};
const ROUND_BASS: Instrument = {...PLAIN_INSTRUMENT, oscillator: triangleOscillator, attackSeconds: 0.02, decaySeconds: 1, sustainLevel: 0.85, releaseSeconds: 0.3, cutoffHz: 2000};
const WARM_PAD: Instrument = {...PLAIN_INSTRUMENT, oscillator: sawOscillator, attackSeconds: 0.45, decaySeconds: 1.2, sustainLevel: 0.8, releaseSeconds: 0.7, cutoffHz: 1300, detuneCents: 12};

const PULSE_LEAD: Instrument = {...PLAIN_INSTRUMENT, oscillator: pulseOscillator(QUARTER_DUTY), attackSeconds: 0.005, decaySeconds: 0.25, sustainLevel: 0.6, releaseSeconds: 0.08, cutoffHz: 4500,
    vibratoSemitones: 0.15, vibratoHz: 5.5, vibratoDelaySeconds: 0.18};
const PLUCK_ARP: Instrument = {...PLAIN_INSTRUMENT, oscillator: pulseOscillator(EIGHTH_DUTY), attackSeconds: 0.002, decaySeconds: 0.08, sustainLevel: 0.2, releaseSeconds: 0.04, cutoffHz: 6000};
const SAW_BASS: Instrument = {...PLAIN_INSTRUMENT, oscillator: sawOscillator, attackSeconds: 0.003, decaySeconds: 0.12, sustainLevel: 0.5, releaseSeconds: 0.03, cutoffHz: 900};

const SQUARE_LEAD: Instrument = {...PLAIN_INSTRUMENT, oscillator: pulseOscillator(SQUARE_DUTY), attackSeconds: 0.003, decaySeconds: 0.18, sustainLevel: 0.55, releaseSeconds: 0.06, cutoffHz: 5000,
    vibratoSemitones: 0.2, vibratoHz: 7, vibratoDelaySeconds: 0.12};
const GRITTY_BASS: Instrument = {...SAW_BASS, cutoffHz: 1400, sustainLevel: 0.6};

const TITLE_PULSE: DrumBar = {kick: "x.......x.......", snare: "", hat: "..x...x...x...x."};
const BEAT: DrumBar = {kick: "x...x...x...x...", snare: "....x.......x...", hat: "..x...x...x...o."};
const CRASH_BEAT: DrumBar = {...BEAT, hat: "c.x...x...x...o."};
const FILL: DrumBar = {kick: "x...x...x...x...", snare: "....x.....x.xxxx", hat: "..x...x...x....."};
const HALF_BEAT: DrumBar = {kick: "x.........x.....", snare: "........x.......", hat: "..x...x...x...x."};
const BUILD: DrumBar = {kick: "x...x...x...x...", snare: "........x...x...", hat: "xxxxxxxxxxxxxxxx"};
const ROLL: DrumBar = {kick: "x...x...x...x...", snare: "x.x.x.x.xxxxxxxx", hat: "xxxxxxxxxxxxxxxx"};
const BOSS_BEAT: DrumBar = {kick: "x..x..x.x..x..x.", snare: "....x.......x...", hat: "x.x.x.x.x.x.x.x."};
const BOSS_CRASH: DrumBar = {...BOSS_BEAT, hat: "c.x.x.x.x.x.x.x."};
const BOSS_FILL: DrumBar = {kick: "x..x..x.x.......", snare: "....x...x.xxxxxx", hat: "x.x.x.x........."};

const TITLE_BASS = "r-------f---o---";
const TITLE_ARP = "0-2-3-4-5-4-3-2-";
const DRIVE_BASS = "r-o-r-o-r-o-r-o-";
const QUARTER_BASS = "r---r---r---o---";
const GALLOP_BASS = "r-rro-rrr-rro-rr";
const PUMP_BASS = "rorororororororo";
const HALF_BASS = "r-------r-------";
const DRIVE_ARP = "0234023402340234";
const BREAK_ARP = "0234543202345432";
const BOSS_ARP = "0213021302130213";

const TITLE_LEAD_A = [
    "E5 - - - - - D5 - C5 - - - B4 - C5 -",
    "A4 - - - - - - - C5 - - - F5 - - -",
    "G5 - - - - - E5 - D5 - - - C5 - - -",
    "D5 - - - - - - - B4 - - - . . . .",
];
const TITLE_LEAD_B = [
    "A5 - - - - - G5 - F5 - - - E5 - - -",
    "D5 - - - - - E5 - G5 - - - F5 - E5 -",
    "E5 - - - - - - - - - - - . . . .",
    "D5 - - - C5 - - - B4 - - - G#4 - - -",
];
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

const TITLE_SONG: Song = {
    file: "musicTitle.wav",
    beatsPerMinute: 96,
    drumSeed: 20261204,
    sections: [
        {chords: ["Am", "F", "C", "G"], bass: TITLE_BASS, arp: TITLE_ARP, padded: true, drums: [NO_DRUMS]},
        {chords: ["Am", "F", "C", "G"], lead: TITLE_LEAD_A, bass: TITLE_BASS, arp: TITLE_ARP, padded: true, drums: [TITLE_PULSE]},
        {chords: ["F", "G", "Am", "E"], lead: TITLE_LEAD_B, bass: TITLE_BASS, arp: TITLE_ARP, padded: true, drums: [TITLE_PULSE]},
    ],
    lead: BELL_LEAD,
    arp: SOFT_ARP,
    bass: ROUND_BASS,
    pad: WARM_PAD,
    mix: {lead: 0.55, arp: 0.2, bass: 0.45, pad: 0.4, drums: 0.4},
    echoDelaySteps: 3,
    echoFeedback: 0.45,
    echoWetGain: 0.45,
    duckDepth: 0.2,
    duckRecoverSeconds: 0.3,
    drive: 1.2,
};

const GAMEPLAY_DRUMS = [CRASH_BEAT, ...repeated(BEAT, GROOVE_BARS), FILL];

const GAMEPLAY_SONG: Song = {
    file: "musicGameplay.wav",
    beatsPerMinute: 128,
    drumSeed: 20261205,
    sections: [
        {chords: ["Am", "F", "C", "G", "Am", "F", "C", "G"], bass: DRIVE_BASS, arp: DRIVE_ARP, padded: false, drums: GAMEPLAY_DRUMS},
        {chords: ["Am", "F", "C", "G", "Am", "F", "G", "E"], lead: GAMEPLAY_LEAD_A, bass: DRIVE_BASS, arp: DRIVE_ARP, padded: true, drums: GAMEPLAY_DRUMS},
        {chords: ["F", "G", "Em", "Am", "F", "G", "E", "E"], lead: GAMEPLAY_LEAD_B, bass: QUARTER_BASS, arp: BREAK_ARP, padded: true,
            drums: [...repeated(HALF_BEAT, GROOVE_BARS), BUILD, ROLL]},
        {chords: ["Am", "F", "C", "G", "Am", "F", "G", "E"], lead: GAMEPLAY_LEAD_C, bass: GALLOP_BASS, arp: DRIVE_ARP, padded: true, drums: GAMEPLAY_DRUMS},
    ],
    lead: PULSE_LEAD,
    arp: PLUCK_ARP,
    bass: SAW_BASS,
    pad: WARM_PAD,
    mix: {lead: 0.45, arp: 0.18, bass: 0.55, pad: 0.25, drums: 0.75},
    echoDelaySteps: 3,
    echoFeedback: 0.35,
    echoWetGain: 0.3,
    duckDepth: 0.5,
    duckRecoverSeconds: 0.15,
    drive: 1.6,
};

const BOSS_DRUMS = [BOSS_CRASH, BOSS_BEAT, BOSS_BEAT, BOSS_FILL];

const BOSS_SONG: Song = {
    file: "musicBoss.wav",
    beatsPerMinute: 150,
    drumSeed: 20261206,
    sections: [
        {chords: ["Am", "Bb", "Am", "E"], bass: GALLOP_BASS, arp: BOSS_ARP, padded: false, drums: BOSS_DRUMS},
        {chords: ["Am", "Bb", "Am", "E"], lead: BOSS_RIFF_A, bass: GALLOP_BASS, arp: BOSS_ARP, padded: false, drums: BOSS_DRUMS},
        {chords: ["Dm", "Bb", "E", "E"], lead: BOSS_RIFF_B, bass: PUMP_BASS, arp: BOSS_ARP, padded: true, drums: [BOSS_BEAT, BOSS_BEAT, BOSS_BEAT, BOSS_FILL]},
        {chords: ["Am", "Am", "Bb", "Bb"], bass: HALF_BASS, arp: BREAK_ARP, padded: true, drums: [HALF_BEAT, HALF_BEAT, BUILD, ROLL]},
        {chords: ["Am", "Bb", "Am", "E"], lead: BOSS_RIFF_A, leadTransposeSemitones: OCTAVE_SEMITONES, bass: GALLOP_BASS, arp: BOSS_ARP, padded: true, drums: BOSS_DRUMS},
    ],
    lead: SQUARE_LEAD,
    arp: PLUCK_ARP,
    bass: GRITTY_BASS,
    pad: WARM_PAD,
    mix: {lead: 0.4, arp: 0.2, bass: 0.6, pad: 0.22, drums: 0.8},
    echoDelaySteps: 3,
    echoFeedback: 0.3,
    echoWetGain: 0.25,
    duckDepth: 0.5,
    duckRecoverSeconds: 0.12,
    drive: 2,
};

export function writeSwarmMusic(fs: typeof FileSystem): readonly string[] {
    return writeSongs(fs, SOUNDS_DIRECTORY, [TITLE_SONG, GAMEPLAY_SONG, BOSS_SONG]);
}
