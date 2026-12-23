import type {Drum} from "./drumKit";
import {closeVoicing, harmonyBelow, harmonyNamed} from "./harmony";
import type {Harmony} from "./harmony";
import {COMMON_TIME} from "./metre";
import type {Metre} from "./metre";
import {hzOf, melodyNotes, melodyStepCountOf, midiOf, stepCountOf, stepNotes} from "./musicNotation";
import type {PatternNote} from "./musicNotation";
import {gainOfDecibels, RENDER_RATE_HZ, samplesIn} from "./renderRate";
import {PartKind} from "./songParts";
import type {ChordPart, DrumPart, NotePart, SongPart} from "./songParts";
import {mixWrapped, StereoBuffer} from "./stereoBuffer";
import {SeededNoise} from "./synthNoise";
import {SoundTakes} from "./soundTakes";
import type {Voice} from "./voices/voice";

const SECONDS_PER_MINUTE = 60;
const SEMITONES_PER_OCTAVE = 12;
const EIGHTH_STEPS = 2;
const NOTE_JOINER = "+";
const FULL = 1;
const HALF = 0.5;
const UNCHANGED_DECIBELS = 0;
const NO_TRANSPOSE = 0;
const NO_SWING = 0;
const TRACK_SEED_STRIDE = 7919;
const DRUM_VELOCITIES: Readonly<Record<string, number>> = {X: 1, x: 0.82, g: 0.4};
const DIGIT_VELOCITY_STEPS = 9;
const BASS_THIRD_TONE = 1;
const VELOCITY_WANDER = 0.04;
const VELOCITY_STEPS = 24;

export interface TrackInstrument {
    readonly voice: Voice;
    readonly looseSeconds?: number;
}

export interface KitPiece {
    readonly drum: Drum;
    readonly decibels: number;
    readonly pan: number;
}

export interface SongSection {
    readonly chords: readonly string[];
    readonly parts: readonly SongPart[];
}

export interface Arrangement {
    readonly beatsPerMinute: number;
    readonly seed: number;
    readonly swing?: number;
    readonly metre?: Metre;
    readonly tracks: Readonly<Record<string, TrackInstrument>>;
    readonly kit: Readonly<Record<string, KitPiece>>;
    readonly sections: readonly SongSection[];
}

export function samplesPerStepOf(song: Arrangement): number {
    return RENDER_RATE_HZ * SECONDS_PER_MINUTE / song.beatsPerMinute / (song.metre ?? COMMON_TIME).stepsPerBeat;
}

function steppedVelocity(velocity: number): number {
    return Math.min(FULL, Math.ceil(velocity * VELOCITY_STEPS) / VELOCITY_STEPS);
}

function drumVelocityOf(symbol: string): number {
    return DRUM_VELOCITIES[symbol] ?? Number(symbol) / DIGIT_VELOCITY_STEPS;
}

function bassMidiOf(symbol: string, harmony: Harmony): number {
    switch (symbol) {
        case "r":
            return harmony.bassMidi;
        case "f":
            return harmony.fifthMidi;
        case "o":
            return harmony.bassMidi + SEMITONES_PER_OCTAVE;
        case "t":
            return harmony.tones[BASS_THIRD_TONE] - SEMITONES_PER_OCTAVE;
        default:
            throw new Error(`"${symbol}" is not a bass step: use r, f, o, t, - or .`);
    }
}

export class SongArranger {
    public readonly length: number;
    public readonly drumBus: StereoBuffer;
    public readonly tracks = new Map<string, StereoBuffer>();
    public readonly kickStarts: number[] = [];
    private readonly samplesPerStep: number;
    private readonly metre: Metre;
    private readonly noises = new Map<string, SeededNoise>();
    private readonly takes = new Map<string, SoundTakes>();

    public constructor(private readonly song: Arrangement) {
        this.metre = song.metre ?? COMMON_TIME;
        this.samplesPerStep = samplesPerStepOf(song);
        const bars = song.sections.reduce((total, section) => total + section.chords.length, 0);
        this.length = Math.round(bars * this.metre.stepsPerBar * this.samplesPerStep);
        this.drumBus = new StereoBuffer(this.length);
        for (const name of [...Object.keys(song.tracks), ...Object.keys(song.kit)]) this.noises.set(name, new SeededNoise(song.seed + this.noises.size * TRACK_SEED_STRIDE));
        for (const [name, noise] of this.noises) this.takes.set(name, new SoundTakes(noise));
        for (const name of Object.keys(song.tracks)) this.tracks.set(name, new StereoBuffer(this.length));
        this.arrange();
    }

    private arrange(): void {
        let bar = 0;
        for (const section of this.song.sections) {
            section.chords.forEach((symbols, index) => {
                for (const part of section.parts) this.playBar(part, index, (bar + index) * this.metre.stepsPerBar, symbols);
            });
            bar += section.chords.length;
        }
    }

    private playBar(part: SongPart, barInSection: number, firstStep: number, symbols: string): void {
        switch (part.kind) {
            case PartKind.Drums:
                return this.playDrums(part, barInSection, firstStep);
            case PartKind.Chords:
                return this.playChords(part, part.bars[barInSection % part.bars.length], firstStep, symbols);
            default:
                return this.playNotes(part, part.bars[barInSection % part.bars.length], firstStep, symbols);
        }
    }

    private harmonyAt(symbols: string, step: number): Harmony {
        const names = symbols.split(" ");
        return harmonyNamed(names[Math.floor(step * names.length / this.metre.stepsPerBar)]);
    }

    private playNotes(part: NotePart, line: string, firstStep: number, symbols: string): void {
        const isMelody = part.kind === PartKind.Melody || part.kind === PartKind.HarmonyBelow;
        const notes = isMelody ? melodyNotes(line) : stepNotes(line);
        this.requireWholeBar(isMelody ? melodyStepCountOf(line) : stepCountOf(line), line);
        for (const note of notes) {
            const harmony = this.harmonyAt(symbols, note.step);
            for (const midi of this.midisOf(part.kind, note, harmony)) this.playNote(part, midi, note, firstStep, 0);
        }
    }

    private midisOf(kind: NotePart["kind"], note: PatternNote, harmony: Harmony): readonly number[] {
        switch (kind) {
            case PartKind.Melody:
                return note.symbol.split(NOTE_JOINER).map(midiOf);
            case PartKind.HarmonyBelow:
                return [harmonyBelow(midiOf(note.symbol.split(NOTE_JOINER)[0]), harmony)];
            case PartKind.Bass:
                return [bassMidiOf(note.symbol, harmony)];
            case PartKind.Arpeggio:
                return [harmony.tones[Number(note.symbol)] + SEMITONES_PER_OCTAVE];
        }
    }

    private playChords(part: ChordPart, line: string, firstStep: number, symbols: string): void {
        this.requireWholeBar(stepCountOf(line), line);
        for (const note of stepNotes(line)) {
            closeVoicing(this.harmonyAt(symbols, note.step), part.centreMidi).forEach((midi, order) => this.playNote(part, midi, note, firstStep, order * part.strumSeconds));
        }
    }

    private playNote(part: NotePart | ChordPart, midi: number, note: PatternNote, firstStep: number, delaySeconds: number): void {
        const instrument = this.song.tracks[part.track], noise = this.noises.get(part.track)!, track = this.tracks.get(part.track)!;
        const start = this.sampleOfStep(firstStep + note.step);
        const loose = samplesIn((instrument.looseSeconds ?? 0) * noise.next() + delaySeconds);
        const velocity = steppedVelocity(this.metre.accents[note.step] + VELOCITY_WANDER * noise.next());
        const playedMidi = midi + (part.transposeSemitones ?? NO_TRANSPOSE), holdSeconds = note.steps * this.samplesPerStep / RENDER_RATE_HZ;
        const sound = this.takes.get(part.track)!.next(`${playedMidi} ${note.steps} ${velocity}`, takeNoise => instrument.voice({hz: hzOf(playedMidi), holdSeconds, velocity}, takeNoise));
        mixWrapped(track, sound, start + loose, gainOfDecibels(part.decibels ?? UNCHANGED_DECIBELS), 0);
    }

    private playDrums(part: DrumPart, barInSection: number, firstStep: number): void {
        const beat = part.bars[barInSection % part.bars.length], gain = gainOfDecibels(part.decibels ?? UNCHANGED_DECIBELS);
        for (const [name, line] of Object.entries(beat)) {
            if (line.length === 0) continue;
            const piece = this.song.kit[name];
            if (piece === undefined) throw new Error(`the kit has no "${name}"`);
            this.requireWholeBar(stepCountOf(line), line);
            const noise = this.noises.get(name)!;
            for (const hit of stepNotes(line)) {
                const start = this.sampleOfStep(firstStep + hit.step), velocity = steppedVelocity(drumVelocityOf(hit.symbol) + VELOCITY_WANDER * noise.next());
                if (name === "kick") this.kickStarts.push(start);
                mixWrapped(this.drumBus, this.takes.get(name)!.next(`${velocity}`, takeNoise => piece.drum(velocity, takeNoise)), start, gain * gainOfDecibels(piece.decibels), piece.pan);
            }
        }
    }

    private sampleOfStep(step: number): number {
        const swung = step % EIGHTH_STEPS === 0 ? NO_SWING : HALF * (this.song.swing ?? NO_SWING);
        return Math.round((step + swung) * this.samplesPerStep);
    }

    private requireWholeBar(steps: number, line: string): void {
        if (steps !== this.metre.stepsPerBar) throw new Error(`"${line}" has ${steps} steps, not ${this.metre.stepsPerBar}`);
    }
}
