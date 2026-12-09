import type * as FileSystem from "fs";
import {pulseOscillator, sawOscillator, triangleOscillator} from "../audio/chipSynth";
import type {Instrument} from "../audio/chipSynth";
import {NO_DRUMS, writeSongs} from "../audio/chipSong";
import type {DrumBar, Song} from "../audio/chipSong";

const SOUNDS_DIRECTORY = "demo/marble/sounds";
const NO_DETUNE_CENTS = 0;
const NO_VIBRATO = 0;
const QUARTER_DUTY = 0.25;

const PLAIN_INSTRUMENT = {detuneCents: NO_DETUNE_CENTS, vibratoSemitones: NO_VIBRATO, vibratoHz: NO_VIBRATO, vibratoDelaySeconds: NO_VIBRATO, gain: 1};

const MUSIC_BOX_LEAD: Instrument = {...PLAIN_INSTRUMENT, oscillator: triangleOscillator, attackSeconds: 0.003, decaySeconds: 0.5, sustainLevel: 0.15, releaseSeconds: 0.6, cutoffHz: 6000};
const GLASS_ARP: Instrument = {...PLAIN_INSTRUMENT, oscillator: triangleOscillator, attackSeconds: 0.002, decaySeconds: 0.25, sustainLevel: 0.05, releaseSeconds: 0.3, cutoffHz: 4000};
const SOFT_BASS: Instrument = {...PLAIN_INSTRUMENT, oscillator: triangleOscillator, attackSeconds: 0.03, decaySeconds: 1.2, sustainLevel: 0.7, releaseSeconds: 0.4, cutoffHz: 1200};
const AIR_PAD: Instrument = {...PLAIN_INSTRUMENT, oscillator: sawOscillator, attackSeconds: 0.8, decaySeconds: 1.5, sustainLevel: 0.7, releaseSeconds: 1, cutoffHz: 900, detuneCents: 8};

const MARIMBA_LEAD: Instrument = {...PLAIN_INSTRUMENT, oscillator: triangleOscillator, attackSeconds: 0.002, decaySeconds: 0.18, sustainLevel: 0.12, releaseSeconds: 0.12, cutoffHz: 5000};
const BUBBLE_ARP: Instrument = {...PLAIN_INSTRUMENT, oscillator: pulseOscillator(QUARTER_DUTY), attackSeconds: 0.002, decaySeconds: 0.07, sustainLevel: 0.1, releaseSeconds: 0.05, cutoffHz: 3500};
const BOUNCY_BASS: Instrument = {...PLAIN_INSTRUMENT, oscillator: triangleOscillator, attackSeconds: 0.005, decaySeconds: 0.2, sustainLevel: 0.5, releaseSeconds: 0.05, cutoffHz: 1500};

const CALM_TICK: DrumBar = {kick: "x...............", snare: "", hat: "....x.......x..."};
const ROLL_GROOVE: DrumBar = {kick: "x.....x...x.....", snare: "....x.......x...", hat: "x.x.x.x.x.x.x.x."};
const HALF_ROLL: DrumBar = {kick: "x.......x.......", snare: "", hat: "..x...x...x...x."};
const TURN_FILL: DrumBar = {kick: "x...x...x...x...", snare: "........x.x.xxxx", hat: "x.x.x.x........."};

const LILT_ARP = "0--2--4-3--2--1-";
const LONG_BASS = "r-------f-------";
const BOUNCE_BASS = "r--o--r-o--r-o-o";
const BOUNCE_ARP = "0.2.4.2.3.2.4.2.";
const SLOW_ARP = "0---2---4---2---";
const HALF_BASS = "r-------o-------";

const TITLE_LEAD_A = [
    "B4 - - - D5 - - - G5 - - - F#5 - D5 -",
    "F#5 - - - - - D5 - B4 - - - D5 - - -",
    "E5 - - - G5 - - - C6 - - - B5 - G5 -",
    "A5 - - - - - - - F#5 - - - . . . .",
];
const TITLE_LEAD_B = [
    "G5 - - - - - E5 - B4 - - - E5 - G5 -",
    "A5 - - - G5 - - - E5 - - - C5 - - -",
    "C5 - - - E5 - - - A5 - - - G5 - E5 -",
    "F#5 - - - - - - - - - - - . . . .",
];
const PLAY_LEAD_A = [
    "C5 - A4 - C5 - F5 - - - E5 - F5 - A5 -",
    "G5 - F5 - D5 - - - A4 - - - D5 - F5 -",
    "F5 - - - D5 - Bb4 - D5 - F5 - Bb5 - - -",
    "A5 - G5 - - - E5 - C5 - - - . . . .",
    "C5 - A4 - C5 - F5 - - - G5 - A5 - C6 -",
    "D6 - C6 - A5 - - - F5 - - - A5 - D6 -",
    "Bb5 - - - G5 - D5 - G5 - - - Bb5 - A5 -",
    "G5 - - - - - - - E5 - - - C5 - - -",
];
const PLAY_LEAD_B = [
    "D5 - - - - - - - F5 - - - - - - -",
    "E5 - - - - - - - G5 - - - - - - -",
    "F5 - - - - - - - A5 - - - D6 - - -",
    "C6 - - - - - - - . . . . . . . .",
];

const TITLE_SONG: Song = {
    file: "musicTitle.wav",
    beatsPerMinute: 80,
    drumSeed: 20261210,
    sections: [
        {chords: ["G", "Em", "C", "D"], bass: LONG_BASS, arp: LILT_ARP, padded: true, drums: [NO_DRUMS]},
        {chords: ["G", "Bm", "C", "D"], lead: TITLE_LEAD_A, bass: LONG_BASS, arp: LILT_ARP, padded: true, drums: [CALM_TICK]},
        {chords: ["Em", "C", "Am", "D"], lead: TITLE_LEAD_B, bass: LONG_BASS, arp: LILT_ARP, padded: true, drums: [CALM_TICK]},
    ],
    lead: MUSIC_BOX_LEAD,
    arp: GLASS_ARP,
    bass: SOFT_BASS,
    pad: AIR_PAD,
    mix: {lead: 0.5, arp: 0.3, bass: 0.35, pad: 0.35, drums: 0.2},
    echoDelaySteps: 6,
    echoFeedback: 0.4,
    echoWetGain: 0.4,
    duckDepth: 0.1,
    duckRecoverSeconds: 0.4,
    drive: 1.1,
};

const PLAY_SONG: Song = {
    file: "musicPlay.wav",
    beatsPerMinute: 100,
    drumSeed: 20261211,
    sections: [
        {chords: ["F", "Dm", "Bb", "C"], bass: BOUNCE_BASS, arp: BOUNCE_ARP, padded: false, drums: [ROLL_GROOVE]},
        {chords: ["F", "Dm", "Bb", "C", "F", "Dm", "Gm", "C"], lead: PLAY_LEAD_A, bass: BOUNCE_BASS, arp: BOUNCE_ARP, padded: true, drums: [ROLL_GROOVE]},
        {chords: ["Bb", "C", "Dm", "C"], lead: PLAY_LEAD_B, bass: HALF_BASS, arp: SLOW_ARP, padded: true, drums: [HALF_ROLL, HALF_ROLL, HALF_ROLL, TURN_FILL]},
    ],
    lead: MARIMBA_LEAD,
    arp: BUBBLE_ARP,
    bass: BOUNCY_BASS,
    pad: AIR_PAD,
    mix: {lead: 0.5, arp: 0.2, bass: 0.55, pad: 0.22, drums: 0.45},
    echoDelaySteps: 3,
    echoFeedback: 0.3,
    echoWetGain: 0.3,
    duckDepth: 0.3,
    duckRecoverSeconds: 0.2,
    drive: 1.3,
};

export function writeMarbleMusic(fs: typeof FileSystem): readonly string[] {
    return writeSongs(fs, SOUNDS_DIRECTORY, [TITLE_SONG, PLAY_SONG]);
}
