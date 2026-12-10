import type * as FileSystem from "fs";
import {pulseOscillator, sawOscillator, triangleOscillator} from "../audio/chipSynth";
import type {Instrument} from "../audio/chipSynth";
import {NO_DRUMS, PLAIN_INSTRUMENT, repeated, writeSongs} from "../audio/chipSong";
import type {DrumBar, Song} from "../audio/chipSong";

const SOUNDS_DIRECTORY = "demo/shopkeeper/sounds";
const QUARTER_DUTY = 0.25;
const EIGHTH_DUTY = 0.125;
const STEP_BARS_BEFORE_TURN = 3;

const MUSIC_BOX_LEAD: Instrument = {...PLAIN_INSTRUMENT, oscillator: triangleOscillator, attackSeconds: 0.004, decaySeconds: 0.7, sustainLevel: 0.2, releaseSeconds: 0.6, cutoffHz: 5200,
    vibratoSemitones: 0.08, vibratoHz: 4.5, vibratoDelaySeconds: 0.35};
const HARP_ARP: Instrument = {...PLAIN_INSTRUMENT, oscillator: pulseOscillator(QUARTER_DUTY), attackSeconds: 0.002, decaySeconds: 0.22, sustainLevel: 0.05, releaseSeconds: 0.3, cutoffHz: 2800};
const SOFT_BASS: Instrument = {...PLAIN_INSTRUMENT, oscillator: triangleOscillator, attackSeconds: 0.03, decaySeconds: 1.2, sustainLevel: 0.7, releaseSeconds: 0.4, cutoffHz: 1200};
const HEARTH_PAD: Instrument = {...PLAIN_INSTRUMENT, oscillator: sawOscillator, attackSeconds: 0.7, decaySeconds: 1.6, sustainLevel: 0.65, releaseSeconds: 1, cutoffHz: 850, detuneCents: 8};

const LUTE_LEAD: Instrument = {...PLAIN_INSTRUMENT, oscillator: pulseOscillator(QUARTER_DUTY), attackSeconds: 0.003, decaySeconds: 0.2, sustainLevel: 0.35, releaseSeconds: 0.1, cutoffHz: 3600,
    vibratoSemitones: 0.1, vibratoHz: 5, vibratoDelaySeconds: 0.2};
const PLUCK_ARP: Instrument = {...PLAIN_INSTRUMENT, oscillator: pulseOscillator(EIGHTH_DUTY), attackSeconds: 0.002, decaySeconds: 0.07, sustainLevel: 0.1, releaseSeconds: 0.05, cutoffHz: 3200};
const BOUNCY_BASS: Instrument = {...PLAIN_INSTRUMENT, oscillator: triangleOscillator, attackSeconds: 0.005, decaySeconds: 0.22, sustainLevel: 0.5, releaseSeconds: 0.06, cutoffHz: 1500};
const SHOP_PAD: Instrument = {...HEARTH_PAD, attackSeconds: 0.4, sustainLevel: 0.5, cutoffHz: 1000};

const CANDLE_TICK: DrumBar = {kick: "x...............", snare: "", hat: "....x.......x..."};
const SHOP_STEP: DrumBar = {kick: "x.......x.......", snare: "....x.......x...", hat: "..x...x...x...x."};
const SHOP_TURN: DrumBar = {kick: "x.......x.......", snare: "....x.......x.xx", hat: "..x...x...x....."};
const SHOP_HUSH: DrumBar = {kick: "x...............", snare: "........x.......", hat: "..x...x...x...x."};

const LILT_ARP = "0--2--4-3--2--1-";
const LONG_BASS = "r-------f-------";
const BOUNCE_BASS = "r--o--r-o--r-o-o";
const BOUNCE_ARP = "0.2.4.2.3.2.4.2.";
const WALK_BASS = "r---f---o---f---";
const SLOW_ARP = "0---2---4---2---";

const TITLE_LEAD_A = [
    "F#5 - - - A5 - - - D6 - - - A5 - F#5 -",
    "D5 - - - - - F#5 - B5 - - - A5 - - -",
    "G5 - - - B5 - - - D6 - - - B5 - G5 -",
    "A5 - - - - - - - E5 - - - . . . .",
];
const TITLE_LEAD_B = [
    "B5 - - - A5 - G5 - D5 - - - G5 - B5 -",
    "A5 - - - - - F#5 - D5 - - - F#5 - - -",
    "G5 - - - E5 - - - B4 - - - E5 - G5 -",
    "E5 - - - - - C#5 - A4 - - - - - - -",
];
const SHOP_LEAD_A = [
    "E5 - G5 - C6 - - - G5 - E5 - G5 - - -",
    "A5 - - - E5 - - - C5 - E5 - A5 - - -",
    "F5 - A5 - C6 - - - A5 - F5 - A5 - C6 -",
    "B5 - - - G5 - - - D5 - - - . . . .",
    "E5 - G5 - C6 - - - D6 - C6 - B5 - C6 -",
    "A5 - - - - - G5 - E5 - - - C5 - - -",
    "D5 - F5 - A5 - - - F5 - D5 - F5 - A5 -",
    "G5 - - - - - - - B4 - - - D5 - - -",
];
const SHOP_LEAD_B = [
    "C6 - - - A5 - - - F5 - - - A5 - - -",
    "B5 - - - - - D6 - B5 - G5 - - - - -",
    "C6 - - - B5 - A5 - E5 - - - A5 - - -",
    "G5 - - - - - - - . . . . . . . .",
];

const TITLE_SONG: Song = {
    file: "musicTitle.wav",
    beatsPerMinute: 75,
    drumSeed: 20261212,
    sections: [
        {chords: ["D", "G", "D", "A"], bass: LONG_BASS, arp: LILT_ARP, padded: true, drums: [NO_DRUMS]},
        {chords: ["D", "Bm", "G", "A"], lead: TITLE_LEAD_A, bass: LONG_BASS, arp: LILT_ARP, padded: true, drums: [CANDLE_TICK]},
        {chords: ["G", "D", "Em", "A"], lead: TITLE_LEAD_B, bass: LONG_BASS, arp: LILT_ARP, padded: true, drums: [CANDLE_TICK]},
    ],
    lead: MUSIC_BOX_LEAD,
    arp: HARP_ARP,
    bass: SOFT_BASS,
    pad: HEARTH_PAD,
    mix: {lead: 0.5, arp: 0.28, bass: 0.35, pad: 0.32, drums: 0.15},
    echoDelaySteps: 6,
    echoFeedback: 0.4,
    echoWetGain: 0.4,
    duckDepth: 0.1,
    duckRecoverSeconds: 0.4,
    drive: 1.1,
};

const SHOP_DRUMS = [...repeated(SHOP_STEP, STEP_BARS_BEFORE_TURN), SHOP_TURN];

const SHOP_SONG: Song = {
    file: "musicShop.wav",
    beatsPerMinute: 100,
    drumSeed: 20261213,
    sections: [
        {chords: ["C", "F", "G", "C"], bass: BOUNCE_BASS, arp: BOUNCE_ARP, padded: false, drums: SHOP_DRUMS},
        {chords: ["C", "Am", "F", "G", "C", "Am", "Dm", "G"], lead: SHOP_LEAD_A, bass: BOUNCE_BASS, arp: BOUNCE_ARP, padded: true, drums: SHOP_DRUMS},
        {chords: ["F", "G", "Am", "G"], lead: SHOP_LEAD_B, bass: WALK_BASS, arp: SLOW_ARP, padded: true, drums: [SHOP_HUSH, SHOP_HUSH, SHOP_HUSH, SHOP_TURN]},
    ],
    lead: LUTE_LEAD,
    arp: PLUCK_ARP,
    bass: BOUNCY_BASS,
    pad: SHOP_PAD,
    mix: {lead: 0.42, arp: 0.18, bass: 0.5, pad: 0.2, drums: 0.3},
    echoDelaySteps: 3,
    echoFeedback: 0.25,
    echoWetGain: 0.25,
    duckDepth: 0.2,
    duckRecoverSeconds: 0.2,
    drive: 1.2,
};

export function writeShopkeeperMusic(fs: typeof FileSystem): readonly string[] {
    return writeSongs(fs, SOUNDS_DIRECTORY, [TITLE_SONG, SHOP_SONG]);
}
