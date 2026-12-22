import type * as FileSystem from "fs";
import {pulseOscillator, sawOscillator, triangleOscillator} from "../audio/chipSynth";
import type {Instrument} from "../audio/chipSynth";
import {NO_DRUMS, writeSongs} from "../audio/chipSong";
import type {DrumBar, Song} from "../audio/chipSong";

const SOUNDS_DIRECTORY = "demo/marble/sounds";
const NO_DETUNE_CENTS = 0;
const NO_VIBRATO = 0;
const QUARTER_DUTY = 0.25;
const EIGHTH_DUTY = 0.125;

const PLAIN_INSTRUMENT = {detuneCents: NO_DETUNE_CENTS, vibratoSemitones: NO_VIBRATO, vibratoHz: NO_VIBRATO, vibratoDelaySeconds: NO_VIBRATO, gain: 1};

const MUSIC_BOX_LEAD: Instrument = {...PLAIN_INSTRUMENT, oscillator: triangleOscillator, attackSeconds: 0.003, decaySeconds: 0.5, sustainLevel: 0.15, releaseSeconds: 0.6, cutoffHz: 6000};
const GLASS_ARP: Instrument = {...PLAIN_INSTRUMENT, oscillator: triangleOscillator, attackSeconds: 0.002, decaySeconds: 0.25, sustainLevel: 0.05, releaseSeconds: 0.3, cutoffHz: 4000};
const SOFT_BASS: Instrument = {...PLAIN_INSTRUMENT, oscillator: triangleOscillator, attackSeconds: 0.03, decaySeconds: 1.2, sustainLevel: 0.7, releaseSeconds: 0.4, cutoffHz: 1200};
const AIR_PAD: Instrument = {...PLAIN_INSTRUMENT, oscillator: sawOscillator, attackSeconds: 0.8, decaySeconds: 1.5, sustainLevel: 0.7, releaseSeconds: 1, cutoffHz: 900, detuneCents: 8};

const MARIMBA_LEAD: Instrument = {...PLAIN_INSTRUMENT, oscillator: triangleOscillator, attackSeconds: 0.002, decaySeconds: 0.18, sustainLevel: 0.12, releaseSeconds: 0.12, cutoffHz: 5000};
const BUBBLE_ARP: Instrument = {...PLAIN_INSTRUMENT, oscillator: pulseOscillator(QUARTER_DUTY), attackSeconds: 0.002, decaySeconds: 0.07, sustainLevel: 0.1, releaseSeconds: 0.05, cutoffHz: 3500};
const BOUNCY_BASS: Instrument = {...PLAIN_INSTRUMENT, oscillator: triangleOscillator, attackSeconds: 0.005, decaySeconds: 0.2, sustainLevel: 0.5, releaseSeconds: 0.05, cutoffHz: 1500};

const ICE_BELL_LEAD: Instrument = {...PLAIN_INSTRUMENT, oscillator: triangleOscillator, attackSeconds: 0.002, decaySeconds: 0.35, sustainLevel: 0.2, releaseSeconds: 0.5, cutoffHz: 7000, detuneCents: 6};
const CLOCKWORK_ARP: Instrument = {...PLAIN_INSTRUMENT, oscillator: pulseOscillator(EIGHTH_DUTY), attackSeconds: 0.001, decaySeconds: 0.05, sustainLevel: 0.05, releaseSeconds: 0.08, cutoffHz: 6500};
const MACHINE_BASS: Instrument = {...PLAIN_INSTRUMENT, oscillator: pulseOscillator(QUARTER_DUTY), attackSeconds: 0.003, decaySeconds: 0.12, sustainLevel: 0.35, releaseSeconds: 0.03, cutoffHz: 700};

const SPRING_LEAD: Instrument = {...PLAIN_INSTRUMENT, oscillator: pulseOscillator(QUARTER_DUTY), attackSeconds: 0.002, decaySeconds: 0.11, sustainLevel: 0.2, releaseSeconds: 0.07, cutoffHz: 4200};
const SKIP_ARP: Instrument = {...PLAIN_INSTRUMENT, oscillator: triangleOscillator, attackSeconds: 0.002, decaySeconds: 0.09, sustainLevel: 0.1, releaseSeconds: 0.06, cutoffHz: 5500};
const RUBBER_BASS: Instrument = {...PLAIN_INSTRUMENT, oscillator: triangleOscillator, attackSeconds: 0.004, decaySeconds: 0.14, sustainLevel: 0.35, releaseSeconds: 0.05, cutoffHz: 1300};

const URGENT_LEAD: Instrument = {...PLAIN_INSTRUMENT, oscillator: pulseOscillator(QUARTER_DUTY), attackSeconds: 0.004, decaySeconds: 0.2, sustainLevel: 0.5, releaseSeconds: 0.08, cutoffHz: 3800, vibratoSemitones: 0.15, vibratoHz: 5.5, vibratoDelaySeconds: 0.2};
const RACING_ARP: Instrument = {...PLAIN_INSTRUMENT, oscillator: triangleOscillator, attackSeconds: 0.002, decaySeconds: 0.06, sustainLevel: 0.15, releaseSeconds: 0.04, cutoffHz: 5000};
const DRIVING_BASS: Instrument = {...PLAIN_INSTRUMENT, oscillator: sawOscillator, attackSeconds: 0.003, decaySeconds: 0.1, sustainLevel: 0.5, releaseSeconds: 0.03, cutoffHz: 900};

const CALM_TICK: DrumBar = {kick: "x...............", snare: "", hat: "....x.......x..."};
const ROLL_GROOVE: DrumBar = {kick: "x.....x...x.....", snare: "....x.......x...", hat: "x.x.x.x.x.x.x.x."};
const HALF_ROLL: DrumBar = {kick: "x.......x.......", snare: "", hat: "..x...x...x...x."};
const TURN_FILL: DrumBar = {kick: "x...x...x...x...", snare: "........x.x.xxxx", hat: "x.x.x.x........."};
const CLOCK_TICK: DrumBar = {kick: "x.....x...x.....", snare: "", hat: "x.xxx.xxx.xxx.xx"};
const CLOCK_GROOVE: DrumBar = {kick: "x.....x...x.....", snare: "....x.......x..g", hat: "x.xxx.xxx.xxx.xx"};
const CLOCK_WIND_UP: DrumBar = {kick: "x.....x...x.....", snare: "....x..g..x.g.xg", hat: "xxxxxxxxxxxxxxxx"};
const SPRING_TAP: DrumBar = {kick: "x..x..x.........", snare: "", hat: "..x...x...x...x."};
const SPRING_GROOVE: DrumBar = {kick: "x..x..x.......x.", snare: "........x.......", hat: "..o...o...o...o."};
const SPRING_SKIP: DrumBar = {kick: "x..x..x.......x.", snare: "......g.x..g..g.", hat: "x.o.x.o.x.o.x.o."};
const SPRING_FILL: DrumBar = {kick: "x..x..x.x.......", snare: "........x..x..x.", hat: "..o...o........."};
const CHASE_PULSE: DrumBar = {kick: "x...x...x...x...", snare: "", hat: "..x...x...x...x."};
const CHASE_GROOVE: DrumBar = {kick: "x...x...x...x.x.", snare: "....x.......x...", hat: "x.o.x.o.x.o.x.o."};
const CHASE_ROLL: DrumBar = {kick: "x...x...x...x...", snare: "g.g.g.g.x.x.xxxx", hat: "x.x.x.x.x.x.x.x."};

const LILT_ARP = "0--2--4-3--2--1-";
const LONG_BASS = "r-------f-------";
const BOUNCE_BASS = "r--o--r-o--r-o-o";
const BOUNCE_ARP = "0.2.4.2.3.2.4.2.";
const SLOW_ARP = "0---2---4---2---";
const HALF_BASS = "r-------o-------";
const MACHINE_BASS_LINE = "r--.r-.r--.r-.o-";
const COG_ARP = "035.024.035.142.";
const DRIP_ARP = "0..3..5..4..2...";
const SPRING_BASS = "r..r..o.r..r..o.";
const HOP_BASS = "r.....o...f.....";
const SKIP_ARP_LINE = "..0.2.4...4.2.0.";
const HOP_ARP = "0..2..4..2..4..2";
const CHASE_BASS = "r.r.r.o.r.r.f.o.";
const CHASE_ARP = "0123210401232104";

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
const WORLD_2_LEAD_A = [
    "C#6 - - F#5 - - A5 - - - G#5 - F#5 - - -",
    "A5 - - F#5 - - D6 - - - C#6 - A5 - - -",
    "E6 - - C#6 - - A5 - - - B5 - C#6 - - -",
    "B5 - - G#5 - - E5 - - - . . . . . .",
    "C#6 - - F#5 - - A5 - - - C#6 - F#6 - - -",
    "E6 - - D6 - - A5 - - - F#5 - A5 - - -",
    "B5 - - D6 - - F#6 - - - D6 - B5 - - -",
    "G#5 - - - - - - - C#6 - - - . . . .",
];
const WORLD_2_LEAD_B = [
    "F#5 - - - - - B5 - - - - - D6 - - -",
    "C#6 - - - - - A5 - - - - - F#5 - - -",
    "E5 - - - - - A5 - - - - - C#6 - - -",
    "B5 - - - - - G#5 - - - - - . . . .",
    "D6 - - - - - C#6 - - - - - B5 - - -",
    "A5 - - - - - D6 - - - - - F#6 - - -",
    "E6 - - - - - C#6 - - - - - G#5 - - -",
    "F5 - - - - - G#5 - - - - - . . . .",
];
const WORLD_3_LEAD_A = [
    "A4 . . C#5 . . E5 . A5 . . E5 . C#5 . .",
    "B4 . . D5 . . G5 . B5 - . G5 . D5 . .",
    "F#5 . . A5 . . D6 . A5 . . F#5 . D5 . .",
    "E5 . . G#5 . . B5 . E6 - - - . . . .",
    "A5 . A5 E5 . . C#5 . E5 . . A5 . C#6 . .",
    "B5 . B5 G5 . . D5 . G5 . . B5 . D6 . .",
    "C#6 . . B5 . . A5 . F#5 . . A5 . D6 . .",
    "B5 . . G#5 . . E5 . A5 - - - . . . .",
];
const WORLD_3_LEAD_B = [
    "F#5 - - . A5 . . . D6 - - . A5 . . .",
    "C#6 - - . A5 . . . E5 - - . . . E5 .",
    "D5 - - . F#5 . . . B5 - - . F#5 . . .",
    "E5 - - . G#5 . . . B5 - - . . . . .",
    "F#5 . . A5 . . D6 . F#6 - - . D6 . . .",
    "E6 . . C#6 . . A5 . C#6 - - . A5 . . .",
    "B5 . . D6 . . B5 . G5 . . B5 . . D6 .",
    "E6 . . B5 . . G#5 . E5 . . . . . . .",
];
const WORLD_4_LEAD_A = [
    "C5 - D5 - Eb5 - G5 - - - F5 - Eb5 - D5 -",
    "Eb5 - - - C5 - - - G4 - C5 - Eb5 - D5 -",
    "C5 - Eb5 - Ab5 - - - G5 - F5 - Eb5 - C5 -",
    "D5 - - - B4 - - - G4 - - - . . . .",
    "C5 - D5 - Eb5 - G5 - - - Ab5 - G5 - F5 -",
    "G5 - - - Bb5 - - - G5 - F5 - Eb5 - F5 -",
    "Ab5 - - - F5 - - - C6 - Bb5 - Ab5 - F5 -",
    "G5 - - - - - F5 - D5 - - - B4 - - -",
];
const WORLD_4_LEAD_B = [
    "C6 - - - - - Ab5 - F5 - - - Ab5 - - -",
    "G5 - - - - - Eb5 - C5 - - - Eb5 - - -",
    "Ab5 - - - - - Eb5 - C5 - - - Eb5 - - -",
    "Bb5 - - - G5 - - - Eb5 - - - G5 - - -",
    "C6 - - - Bb5 - Ab5 - F5 - - - Ab5 - C6 -",
    "Eb6 - - - C6 - - - Ab5 - - - C6 - - -",
    "D6 - - - - - - - B5 - - - - - - -",
    "G5 - - - - - - - . . . . . . . .",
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

const WORLD_2_SONG: Song = {
    file: "musicWorld2.wav",
    beatsPerMinute: 120,
    drumSeed: 20261222,
    sections: [
        {chords: ["F#m", "F#m", "D", "E"], bass: MACHINE_BASS_LINE, arp: COG_ARP, padded: false, drums: [CLOCK_TICK]},
        {chords: ["F#m", "D", "A", "E", "F#m", "D", "Bm", "C#m"], lead: WORLD_2_LEAD_A, bass: MACHINE_BASS_LINE, arp: COG_ARP, padded: true, drums: [CLOCK_GROOVE]},
        {chords: ["Bm", "D", "A", "E", "Bm", "D", "C#m", "C#"], lead: WORLD_2_LEAD_B, bass: HALF_BASS, arp: DRIP_ARP, padded: true, drums: [CLOCK_TICK, CLOCK_TICK, CLOCK_TICK, CLOCK_TICK, CLOCK_GROOVE, CLOCK_GROOVE, CLOCK_GROOVE, CLOCK_WIND_UP]},
    ],
    lead: ICE_BELL_LEAD,
    arp: CLOCKWORK_ARP,
    bass: MACHINE_BASS,
    pad: AIR_PAD,
    mix: {lead: 0.56, arp: 0.27, bass: 0.58, pad: 0.3, drums: 0.34},
    echoDelaySteps: 3,
    echoFeedback: 0.45,
    echoWetGain: 0.45,
    duckDepth: 0.2,
    duckRecoverSeconds: 0.25,
    drive: 1.5,
};

const WORLD_3_SONG: Song = {
    file: "musicWorld3.wav",
    beatsPerMinute: 160,
    drumSeed: 20261224,
    sections: [
        {chords: ["A", "G", "D", "E"], bass: SPRING_BASS, arp: SKIP_ARP_LINE, padded: false, drums: [SPRING_TAP]},
        {chords: ["A", "G", "D", "E", "A", "G", "D", "E"], lead: WORLD_3_LEAD_A, bass: SPRING_BASS, arp: SKIP_ARP_LINE, padded: false, drums: [SPRING_GROOVE]},
        {chords: ["D", "A", "Bm", "E", "D", "A", "G", "E"], lead: WORLD_3_LEAD_B, bass: HOP_BASS, arp: HOP_ARP, padded: true, drums: [SPRING_SKIP]},
        {chords: ["A", "G", "A", "E"], bass: SPRING_BASS, arp: HOP_ARP, padded: false, drums: [SPRING_TAP, SPRING_TAP, SPRING_TAP, SPRING_FILL]},
    ],
    lead: SPRING_LEAD,
    arp: SKIP_ARP,
    bass: RUBBER_BASS,
    pad: AIR_PAD,
    mix: {lead: 0.3, arp: 0.34, bass: 0.6, pad: 0.18, drums: 0.42},
    echoDelaySteps: 3,
    echoFeedback: 0.25,
    echoWetGain: 0.28,
    duckDepth: 0.25,
    duckRecoverSeconds: 0.2,
    drive: 1.75,
};

const WORLD_4_SONG: Song = {
    file: "musicWorld4.wav",
    beatsPerMinute: 150,
    drumSeed: 20261223,
    sections: [
        {chords: ["Cm", "Cm", "Ab", "G"], bass: CHASE_BASS, arp: CHASE_ARP, padded: false, drums: [CHASE_PULSE]},
        {chords: ["Cm", "Cm", "Ab", "G", "Cm", "Eb", "Fm", "G"], lead: WORLD_4_LEAD_A, bass: CHASE_BASS, arp: CHASE_ARP, padded: true, drums: [CHASE_GROOVE]},
        {chords: ["Fm", "Cm", "Ab", "Eb", "Fm", "Ab", "G", "G"], lead: WORLD_4_LEAD_B, bass: CHASE_BASS, arp: CHASE_ARP, padded: true, drums: [CHASE_GROOVE]},
        {chords: ["Fm", "Fm", "G", "G"], bass: HALF_BASS, arp: CHASE_ARP, padded: true, drums: [CHASE_PULSE, CHASE_PULSE, CHASE_PULSE, CHASE_ROLL]},
    ],
    lead: URGENT_LEAD,
    arp: RACING_ARP,
    bass: DRIVING_BASS,
    pad: AIR_PAD,
    mix: {lead: 0.24, arp: 0.21, bass: 0.52, pad: 0.24, drums: 0.54},
    echoDelaySteps: 3,
    echoFeedback: 0.25,
    echoWetGain: 0.25,
    duckDepth: 0.4,
    duckRecoverSeconds: 0.2,
    drive: 1.4,
};

export function writeMarbleMusic(fs: typeof FileSystem): readonly string[] {
    return writeSongs(fs, SOUNDS_DIRECTORY, [TITLE_SONG, PLAY_SONG, WORLD_2_SONG, WORLD_3_SONG, WORLD_4_SONG]);
}
