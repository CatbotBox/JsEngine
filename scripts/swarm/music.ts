import type * as FileSystem from "fs";
import {normalizeToPeak} from "../audio/soundSynth";
import {LoopTrack, MUSIC_SAMPLE_RATE_HZ, playNote, pulseOscillator, sawOscillator, triangleOscillator, writeMusic} from "../audio/chipSynth";
import type {Instrument} from "../audio/chipSynth";
import {DrumKit} from "../audio/chipDrums";
import {duckedOnBeats, mixedInto, saturated, withLoopedEcho} from "../audio/loopEffects";
import {chordNamed, melodyNotes, melodyStepCountOf, midiOf, stepCountOf, stepNotes} from "../audio/musicNotation";
import type {Chord, PatternNote} from "../audio/musicNotation";

const SOUNDS_DIRECTORY = "demo/swarm/sounds";
const SECONDS_PER_MINUTE = 60;
const STEPS_PER_BEAT = 4;
const BEATS_PER_BAR = 4;
const STEPS_PER_BAR = STEPS_PER_BEAT * BEATS_PER_BAR;
const OCTAVE_SEMITONES = 12;
const FIFTH_SEMITONES = 7;
const TRIAD_TONES = 3;
const NO_TRANSPOSE = 0;
const NO_DETUNE_CENTS = 0;
const NO_VIBRATO = 0;
const SQUARE_DUTY = 0.5;
const QUARTER_DUTY = 0.25;
const EIGHTH_DUTY = 0.125;
const PHRASE_BARS = 4;
const GROOVE_BARS = 6;
const NO_HITS: readonly never[] = [];
const OPEN_HAT = "o";
const CRASH = "c";
const KICK_GAIN = 1;
const SNARE_GAIN = 0.7;
const CLOSED_HAT_GAIN = 0.22;
const OPEN_HAT_GAIN = 0.26;
const CRASH_GAIN = 0.3;
const BASS_OFFSETS: Readonly<Record<string, number>> = {r: -OCTAVE_SEMITONES, f: FIFTH_SEMITONES - OCTAVE_SEMITONES, o: 0};

interface DrumBar {
    readonly kick: string;
    readonly snare: string;
    readonly hat: string;
}

interface SongSection {
    readonly chords: readonly string[];
    readonly lead?: readonly string[];
    readonly leadTransposeSemitones?: number;
    readonly bass?: string;
    readonly arp?: string;
    readonly padded: boolean;
    readonly drums: readonly DrumBar[];
}

interface SongMix {
    readonly lead: number;
    readonly arp: number;
    readonly bass: number;
    readonly pad: number;
    readonly drums: number;
}

interface Song {
    readonly file: string;
    readonly beatsPerMinute: number;
    readonly drumSeed: number;
    readonly sections: readonly SongSection[];
    readonly lead: Instrument;
    readonly arp: Instrument;
    readonly bass: Instrument;
    readonly pad: Instrument;
    readonly mix: SongMix;
    readonly echoDelaySteps: number;
    readonly echoFeedback: number;
    readonly echoWetGain: number;
    readonly duckDepth: number;
    readonly duckRecoverSeconds: number;
    readonly drive: number;
}

function repeated<T>(item: T, count: number): T[] {
    return Array.from({length: count}, () => item);
}

const PLAIN_INSTRUMENT = {detuneCents: NO_DETUNE_CENTS, vibratoSemitones: NO_VIBRATO, vibratoHz: NO_VIBRATO, vibratoDelaySeconds: NO_VIBRATO, gain: 1};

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

const NO_DRUMS: DrumBar = {kick: "", snare: "", hat: ""};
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

class SongRenderer {
    private readonly samplesPerStep: number;
    private readonly lead: LoopTrack;
    private readonly arp: LoopTrack;
    private readonly bass: LoopTrack;
    private readonly pad: LoopTrack;
    private readonly drums: LoopTrack;
    private readonly kit: DrumKit;

    public constructor(private readonly song: Song) {
        this.samplesPerStep = MUSIC_SAMPLE_RATE_HZ * SECONDS_PER_MINUTE / song.beatsPerMinute / STEPS_PER_BEAT;
        if (!Number.isInteger(this.samplesPerStep)) throw new Error(`${song.file}: ${song.beatsPerMinute} BPM gives ${this.samplesPerStep} samples per step; pick a tempo with whole steps`);
        const bars = song.sections.reduce((total, section) => total + section.chords.length, 0);
        const length = bars * STEPS_PER_BAR * this.samplesPerStep;
        this.lead = new LoopTrack(length);
        this.arp = new LoopTrack(length);
        this.bass = new LoopTrack(length);
        this.pad = new LoopTrack(length);
        this.drums = new LoopTrack(length);
        this.kit = new DrumKit(song.drumSeed);
    }

    public render(): Float32Array {
        let bar = 0;
        for (const section of this.song.sections) {
            section.chords.forEach((name, barInSection) => this.renderBar(section, barInSection, (bar + barInSection) * STEPS_PER_BAR * this.samplesPerStep, chordNamed(name)));
            bar += section.chords.length;
        }
        const song = this.song, delaySamples = song.echoDelaySteps * this.samplesPerStep, samplesPerBeat = STEPS_PER_BEAT * this.samplesPerStep;
        const mix = new Float32Array(this.lead.samples.length);
        mixedInto(mix, withLoopedEcho(this.lead.samples, delaySamples, song.echoFeedback, song.echoWetGain), song.mix.lead);
        mixedInto(mix, withLoopedEcho(this.arp.samples, delaySamples, song.echoFeedback, song.echoWetGain), song.mix.arp);
        mixedInto(mix, this.bass.samples, song.mix.bass);
        mixedInto(mix, duckedOnBeats(this.pad.samples, samplesPerBeat, song.duckDepth, song.duckRecoverSeconds), song.mix.pad);
        mixedInto(mix, this.drums.samples, song.mix.drums);
        return normalizeToPeak(saturated(mix, song.drive));
    }

    private renderBar(section: SongSection, barInSection: number, barStart: number, chord: Chord): void {
        const song = this.song, step = this.samplesPerStep;
        const lead = section.lead?.[barInSection];
        if (lead !== undefined) {
            this.requireBarLength(melodyStepCountOf(lead), lead);
            const transpose = section.leadTransposeSemitones ?? NO_TRANSPOSE;
            for (const note of melodyNotes(lead)) playNote(this.lead, barStart + note.step * step, note.steps * step, midiOf(note.symbol) + transpose, song.lead);
        }
        if (section.bass !== undefined) {
            for (const note of this.barNotes(section.bass)) playNote(this.bass, barStart + note.step * step, note.steps * step, chord.rootMidi + BASS_OFFSETS[note.symbol], song.bass);
        }
        if (section.arp !== undefined) {
            for (const note of this.barNotes(section.arp)) playNote(this.arp, barStart + note.step * step, note.steps * step, chord.tones[Number(note.symbol)] + OCTAVE_SEMITONES, song.arp);
        }
        if (section.padded) for (const tone of chord.tones.slice(0, TRIAD_TONES)) playNote(this.pad, barStart, STEPS_PER_BAR * step, tone, song.pad);
        this.renderDrums(section.drums[barInSection % section.drums.length], barStart);
    }

    private renderDrums(drums: DrumBar, barStart: number): void {
        const step = this.samplesPerStep;
        for (const hit of this.barHits(drums.kick)) this.kit.kick(this.drums, barStart + hit.step * step, KICK_GAIN);
        for (const hit of this.barHits(drums.snare)) this.kit.snare(this.drums, barStart + hit.step * step, SNARE_GAIN);
        for (const hit of this.barHits(drums.hat)) {
            const start = barStart + hit.step * step;
            if (hit.symbol === CRASH) this.kit.crash(this.drums, start, CRASH_GAIN);
            else if (hit.symbol === OPEN_HAT) this.kit.openHat(this.drums, start, OPEN_HAT_GAIN);
            else this.kit.closedHat(this.drums, start, CLOSED_HAT_GAIN);
        }
    }

    private barHits(lane: string): readonly PatternNote[] {
        return lane.length === 0 ? NO_HITS : this.barNotes(lane);
    }

    private barNotes(pattern: string): readonly PatternNote[] {
        this.requireBarLength(stepCountOf(pattern), pattern);
        return stepNotes(pattern);
    }

    private requireBarLength(steps: number, pattern: string): void {
        if (steps !== STEPS_PER_BAR) throw new Error(`${this.song.file}: "${pattern}" has ${steps} steps, not ${STEPS_PER_BAR}`);
    }
}

export function writeSwarmMusic(fs: typeof FileSystem): readonly string[] {
    return [TITLE_SONG, GAMEPLAY_SONG, BOSS_SONG].map(song => {
        const path = `${SOUNDS_DIRECTORY}/${song.file}`;
        writeMusic(fs, path, new SongRenderer(song).render());
        return path;
    });
}
