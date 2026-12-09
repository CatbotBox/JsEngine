import type * as FileSystem from "fs";
import {pulseOscillator, sawOscillator, triangleOscillator} from "../audio/chipSynth";
import type {Instrument} from "../audio/chipSynth";
import {NO_DRUMS, PLAIN_INSTRUMENT, repeated, writeSongs} from "../audio/chipSong";
import type {DrumBar, Song} from "../audio/chipSong";

const SOUNDS_DIRECTORY = "demo/tanks/sounds";
const SQUARE_DUTY = 0.5;
const QUARTER_DUTY = 0.25;
const EIGHTH_DUTY = 0.125;
const GROOVE_BARS = 6;
const NO_ECHO = 0;

const BUGLE_LEAD: Instrument = {...PLAIN_INSTRUMENT, oscillator: sawOscillator, attackSeconds: 0.015, decaySeconds: 0.3, sustainLevel: 0.7, releaseSeconds: 0.08, cutoffHz: 2400,
    vibratoSemitones: 0.15, vibratoHz: 5.5, vibratoDelaySeconds: 0.2};
const FIFE_ARP: Instrument = {...PLAIN_INSTRUMENT, oscillator: pulseOscillator(EIGHTH_DUTY), attackSeconds: 0.003, decaySeconds: 0.1, sustainLevel: 0.25, releaseSeconds: 0.05, cutoffHz: 5000};
const TUBA_BASS: Instrument = {...PLAIN_INSTRUMENT, oscillator: triangleOscillator, attackSeconds: 0.006, decaySeconds: 0.18, sustainLevel: 0.55, releaseSeconds: 0.06, cutoffHz: 1500};
const BRASS_PAD: Instrument = {...PLAIN_INSTRUMENT, oscillator: pulseOscillator(SQUARE_DUTY), attackSeconds: 0.08, decaySeconds: 0.8, sustainLevel: 0.7, releaseSeconds: 0.4, cutoffHz: 1100, detuneCents: 8};

const SIGNAL_LEAD: Instrument = {...PLAIN_INSTRUMENT, oscillator: pulseOscillator(SQUARE_DUTY), attackSeconds: 0.004, decaySeconds: 0.2, sustainLevel: 0.6, releaseSeconds: 0.06, cutoffHz: 4200,
    vibratoSemitones: 0.18, vibratoHz: 6.5, vibratoDelaySeconds: 0.15};
const TREAD_BASS: Instrument = {...PLAIN_INSTRUMENT, oscillator: sawOscillator, attackSeconds: 0.003, decaySeconds: 0.1, sustainLevel: 0.45, releaseSeconds: 0.03, cutoffHz: 1000};
const RADIO_ARP: Instrument = {...PLAIN_INSTRUMENT, oscillator: pulseOscillator(QUARTER_DUTY), attackSeconds: 0.002, decaySeconds: 0.07, sustainLevel: 0.2, releaseSeconds: 0.04, cutoffHz: 5500};

const MARCH: DrumBar = {kick: "x.......x.......", snare: "x.gxx.g.x.gxx.g.", hat: ""};
const MARCH_CRASH: DrumBar = {...MARCH, hat: "c..............."};
const MARCH_ROLL: DrumBar = {kick: "x.......x.......", snare: "x.gxx.g.xxxxxxxx", hat: ""};
const CADENCE: DrumBar = {kick: "x.......x.......", snare: "x.ggx.ggx.ggxxx.", hat: ""};

const BATTLE_BEAT: DrumBar = {kick: "x.......x.x.....", snare: "....x..g....x..g", hat: "x.x.x.x.x.x.x.x."};
const BATTLE_CRASH: DrumBar = {...BATTLE_BEAT, hat: "c.x.x.x.x.x.x.x."};
const BATTLE_FILL: DrumBar = {kick: "x.......x.......", snare: "....x...x.x.xxxx", hat: "x.x.x.x........."};
const BATTLE_ROLL: DrumBar = {kick: "x...x...x...x...", snare: "x.gxx.gxxxxxxxxx", hat: ""};
const INTENSE_BEAT: DrumBar = {kick: "x..xx...x..xx...", snare: "....x..g....x.gg", hat: "xxxxxxxxxxxxxxxx"};
const INTENSE_CRASH: DrumBar = {...INTENSE_BEAT, hat: "c.xxxxxxxxxxxxxx"};

const FANFARE_ROLL: DrumBar = {kick: "x.......x.......", snare: "x.xxx.xxxxxxxxxx", hat: ""};
const FANFARE_HIT: DrumBar = {kick: "x...............", snare: "x...............", hat: "c..............."};
const DIRGE: DrumBar = {kick: "x.......x.......", snare: "x.....g.x.......", hat: ""};
const DIRGE_END: DrumBar = {kick: "x...............", snare: "", hat: ""};

const OOM_PAH_BASS = "r-..f-..r-..f-..";
const MARCH_ARP = "0.2.1.2.0.2.1.2.";
const TREAD_BASS_LINE = "r.rrr.rrr.rrf.o.";
const CHARGE_BASS = "r-r-r-r-r-r-o-f-";
const PUMP_BASS = "rorororororororo";
const GALLOP_BASS = "r-rrr-rrr-rrr-rr";
const BATTLE_ARP = "0.2.1.2.0.2.1.2.";
const INTENSE_ARP = "0213021302130213";
const HELD_ROOT_BASS = "r-------........";
const ROLLED_CHORD_ARP = "012345-----.....";

const TITLE_LEAD_A = [
    "C5 - - C5 Eb5 - - C5 G5 - - - - - . .",
    "Ab5 - - G5 F5 - - Eb5 C5 - - - Eb5 - - .",
    "Bb4 - - Bb4 Eb5 - - G5 Bb5 - - - G5 - Eb5 -",
    "D5 - - - B4 - - - G4 - - - . . . .",
];
const TITLE_LEAD_B = [
    "F5 - - F5 Ab5 - - F5 C6 - - - Ab5 - F5 -",
    "Eb5 - - D5 C5 - - Eb5 G5 - - - - - . .",
    "D5 - - D5 G5 - - F5 Eb5 - - - D5 - B4 -",
    "C5 - - - - - - - G4 - - - C5 - . .",
];
const BATTLE_LEAD_A = [
    "C5 - . C5 . C5 Eb5 - G5 - . G5 F5 - Eb5 -",
    "D5 - Eb5 - C5 - - - . . G4 - C5 - D5 -",
    "Eb5 - . Eb5 . Eb5 Ab5 - C6 - . C6 Bb5 - Ab5 -",
    "G5 - - - F5 - - - D5 - - - Bb4 - - -",
    "C5 - . C5 . C5 Eb5 - G5 - . G5 F5 - Eb5 -",
    "G5 - Ab5 - G5 - F5 - Eb5 - - - D5 - C5 -",
    "Eb5 - . Eb5 . Eb5 F5 - Ab5 - . Ab5 G5 - F5 -",
    "D5 - - - - - B4 - G4 - - - . . . .",
];
const BATTLE_LEAD_B = [
    "C6 - - - - - Ab5 - Eb5 - - - Ab5 - C6 -",
    "D6 - - - - - Bb5 - F5 - - - Bb5 - D6 -",
    "Eb6 - - - D6 - - - Bb5 - - - G5 - - -",
    "B5 - - - - - - - G5 - - - D5 - - -",
    "C6 - - - - - Ab5 - Eb5 - - - Ab5 - C6 -",
    "D6 - - - - - F6 - D6 - - - Bb5 - - -",
    "B5 - - - D6 - - - G6 - - - F6 - D6 -",
    "B5 - - - - - - - . . . . . . . .",
];
const INTENSE_LEAD = [
    "G5 . G5 . G5 . Ab5 - G5 - F5 - Eb5 - D5 -",
    "F5 . F5 . F5 . G5 - F5 - Eb5 - D5 - Bb4 -",
    "Eb5 . Eb5 . Eb5 . F5 - Eb5 - D5 - C5 - Eb5 -",
    "D5 - - - G5 - - - B5 - - - D6 - - -",
    "C6 - - - G5 - - - Eb6 - - - D6 - C6 -",
    "D6 - - - Bb5 - - - F6 - - - Eb6 - D6 -",
    "C6 - - - Ab5 - - - Eb6 - - - D6 - C6 -",
    "B5 - - - - - - - D6 - - - B5 - G5 -",
];
const STAGE_CLEAR_LEAD = [
    "F5 - - F5 F5 - F5 - Bb5 - - - D6 - - -",
    "C6 - - - - - - - - - - . . . . .",
];
const GAME_OVER_LEAD = [
    "Eb5 - - Eb5 C5 - - - Ab4 - - - G4 - - -",
    "C5 - - - - - - - - - - . . . . .",
];

const TITLE_SONG: Song = {
    file: "musicTitle.wav",
    beatsPerMinute: 100,
    drumSeed: 20261210,
    sections: [
        {chords: ["Cm", "Cm", "Ab", "G"], bass: OOM_PAH_BASS, padded: false, drums: [MARCH_CRASH, MARCH, CADENCE, MARCH_ROLL]},
        {chords: ["Cm", "Ab", "Eb", "G"], lead: TITLE_LEAD_A, bass: OOM_PAH_BASS, arp: MARCH_ARP, padded: true, drums: [MARCH_CRASH, MARCH, MARCH, CADENCE]},
        {chords: ["Fm", "Cm", "G", "Cm"], lead: TITLE_LEAD_B, bass: OOM_PAH_BASS, arp: MARCH_ARP, padded: true, drums: [MARCH_CRASH, MARCH, CADENCE, MARCH_ROLL]},
    ],
    lead: BUGLE_LEAD,
    arp: FIFE_ARP,
    bass: TUBA_BASS,
    pad: BRASS_PAD,
    mix: {lead: 0.5, arp: 0.12, bass: 0.5, pad: 0.3, drums: 0.85},
    echoDelaySteps: 3,
    echoFeedback: 0.3,
    echoWetGain: 0.3,
    duckDepth: 0.15,
    duckRecoverSeconds: 0.25,
    drive: 1.3,
};

const BATTLE_A_DRUMS = [BATTLE_CRASH, ...repeated(BATTLE_BEAT, GROOVE_BARS), BATTLE_FILL];
const BATTLE_B_DRUMS = [BATTLE_CRASH, ...repeated(BATTLE_BEAT, GROOVE_BARS), BATTLE_ROLL];

const BATTLE_SONG: Song = {
    file: "musicBattle.wav",
    beatsPerMinute: 150,
    drumSeed: 20261211,
    sections: [
        {chords: ["Cm", "Cm", "Ab", "Bb", "Cm", "Cm", "Ab", "G"], lead: BATTLE_LEAD_A, bass: TREAD_BASS_LINE, arp: BATTLE_ARP, padded: false, drums: BATTLE_A_DRUMS},
        {chords: ["Ab", "Bb", "Eb", "G", "Ab", "Bb", "G", "G"], lead: BATTLE_LEAD_B, bass: CHARGE_BASS, arp: BATTLE_ARP, padded: true, drums: BATTLE_B_DRUMS},
    ],
    lead: SIGNAL_LEAD,
    arp: RADIO_ARP,
    bass: TREAD_BASS,
    pad: BRASS_PAD,
    mix: {lead: 0.42, arp: 0.15, bass: 0.55, pad: 0.22, drums: 0.8},
    echoDelaySteps: 3,
    echoFeedback: 0.3,
    echoWetGain: 0.25,
    duckDepth: 0.45,
    duckRecoverSeconds: 0.12,
    drive: 1.7,
};

const INTENSE_DRUMS = [INTENSE_CRASH, ...repeated(INTENSE_BEAT, GROOVE_BARS), BATTLE_ROLL];

const BATTLE_INTENSE_SONG: Song = {
    file: "musicBattleIntense.wav",
    beatsPerMinute: 150,
    drumSeed: 20261212,
    sections: [
        {chords: ["Cm", "Cm", "Ab", "Bb", "Cm", "Cm", "Ab", "G"], lead: BATTLE_LEAD_A, bass: PUMP_BASS, arp: INTENSE_ARP, padded: true, drums: INTENSE_DRUMS},
        {chords: ["Cm", "Bb", "Ab", "G", "Cm", "Bb", "Ab", "G"], lead: INTENSE_LEAD, bass: GALLOP_BASS, arp: INTENSE_ARP, padded: true, drums: INTENSE_DRUMS},
    ],
    lead: SIGNAL_LEAD,
    arp: RADIO_ARP,
    bass: TREAD_BASS,
    pad: BRASS_PAD,
    mix: {lead: 0.42, arp: 0.2, bass: 0.6, pad: 0.25, drums: 0.85},
    echoDelaySteps: 3,
    echoFeedback: 0.3,
    echoWetGain: 0.25,
    duckDepth: 0.5,
    duckRecoverSeconds: 0.1,
    drive: 2,
};

const STAGE_CLEAR_STING: Song = {
    file: "musicStageClear.wav",
    beatsPerMinute: 150,
    drumSeed: 20261213,
    sections: [
        {chords: ["Bb", "C"], lead: STAGE_CLEAR_LEAD, bass: HELD_ROOT_BASS, arp: ROLLED_CHORD_ARP, padded: false, drums: [FANFARE_ROLL, FANFARE_HIT]},
    ],
    lead: BUGLE_LEAD,
    arp: FIFE_ARP,
    bass: TUBA_BASS,
    pad: BRASS_PAD,
    mix: {lead: 0.55, arp: 0.25, bass: 0.5, pad: 0, drums: 0.7},
    echoDelaySteps: 3,
    echoFeedback: NO_ECHO,
    echoWetGain: NO_ECHO,
    duckDepth: NO_ECHO,
    duckRecoverSeconds: 0.1,
    drive: 1.3,
};

const GAME_OVER_STING: Song = {
    file: "musicGameOver.wav",
    beatsPerMinute: 120,
    drumSeed: 20261214,
    sections: [
        {chords: ["Ab", "Cm"], lead: GAME_OVER_LEAD, bass: HELD_ROOT_BASS, arp: ROLLED_CHORD_ARP, padded: false, drums: [DIRGE, DIRGE_END]},
    ],
    lead: BUGLE_LEAD,
    arp: FIFE_ARP,
    bass: TUBA_BASS,
    pad: BRASS_PAD,
    mix: {lead: 0.55, arp: 0.2, bass: 0.55, pad: 0, drums: 0.6},
    echoDelaySteps: 3,
    echoFeedback: NO_ECHO,
    echoWetGain: NO_ECHO,
    duckDepth: NO_ECHO,
    duckRecoverSeconds: 0.1,
    drive: 1.2,
};

export function writeTanksMusic(fs: typeof FileSystem): readonly string[] {
    return writeSongs(fs, SOUNDS_DIRECTORY, [TITLE_SONG, BATTLE_SONG, BATTLE_INTENSE_SONG, STAGE_CLEAR_STING, GAME_OVER_STING]);
}
