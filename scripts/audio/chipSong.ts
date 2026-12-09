import type * as FileSystem from "fs";
import {normalizeToPeak} from "./soundSynth";
import {LoopTrack, MUSIC_SAMPLE_RATE_HZ, playNote, writeMusic} from "./chipSynth";
import type {Instrument} from "./chipSynth";
import {DrumKit} from "./chipDrums";
import {duckedOnBeats, mixedInto, saturated, withLoopedEcho} from "./loopEffects";
import {chordNamed, melodyNotes, melodyStepCountOf, midiOf, stepCountOf, stepNotes} from "./musicNotation";
import type {Chord, PatternNote} from "./musicNotation";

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
const NO_HITS: readonly never[] = [];
const OPEN_HAT = "o";
const CRASH = "c";
const GHOST_SNARE = "g";
const KICK_GAIN = 1;
const SNARE_GAIN = 0.7;
const GHOST_SNARE_GAIN = 0.25;
const CLOSED_HAT_GAIN = 0.22;
const OPEN_HAT_GAIN = 0.26;
const CRASH_GAIN = 0.3;
const BASS_OFFSETS: Readonly<Record<string, number>> = {r: -OCTAVE_SEMITONES, f: FIFTH_SEMITONES - OCTAVE_SEMITONES, o: 0};

export interface DrumBar {
    readonly kick: string;
    readonly snare: string;
    readonly hat: string;
}

export interface SongSection {
    readonly chords: readonly string[];
    readonly lead?: readonly string[];
    readonly leadTransposeSemitones?: number;
    readonly bass?: string;
    readonly arp?: string;
    readonly padded: boolean;
    readonly drums: readonly DrumBar[];
}

export interface SongMix {
    readonly lead: number;
    readonly arp: number;
    readonly bass: number;
    readonly pad: number;
    readonly drums: number;
}

export interface Song {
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

export const NO_DRUMS: DrumBar = {kick: "", snare: "", hat: ""};

export const PLAIN_INSTRUMENT = {detuneCents: NO_DETUNE_CENTS, vibratoSemitones: NO_VIBRATO, vibratoHz: NO_VIBRATO, vibratoDelaySeconds: NO_VIBRATO, gain: 1};

export function repeated<T>(item: T, count: number): T[] {
    return Array.from({length: count}, () => item);
}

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
        for (const hit of this.barHits(drums.snare)) this.kit.snare(this.drums, barStart + hit.step * step, hit.symbol === GHOST_SNARE ? GHOST_SNARE_GAIN : SNARE_GAIN);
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

export function writeSongs(fs: typeof FileSystem, directory: string, songs: readonly Song[]): readonly string[] {
    return songs.map(song => {
        const path = `${directory}/${song.file}`;
        writeMusic(fs, path, new SongRenderer(song).render());
        return path;
    });
}
