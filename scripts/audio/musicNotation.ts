export const HOLD = "-";
export const REST = ".";

const NOTE_NAME = /^([A-G])([#b]?)(\d)$/;
const CHORD_NAME = /^([A-G])([#b]?)(m?)$/;
const TOKEN_SEPARATOR = /\s+/;
const PITCH_CLASSES: Readonly<Record<string, number>> = {C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11};
const SHARP = "#";
const FLAT = "b";
const SHARP_SEMITONES = 1;
const FLAT_SEMITONES = -1;
const NATURAL_SEMITONES = 0;
const MINOR_SUFFIX = "m";
const SEMITONES_PER_OCTAVE = 12;
const MIDI_OCTAVE_BELOW_ZERO = 1;
const A4_MIDI = 69;
const A4_HZ = 440;
const OCTAVE_RATIO = 2;
const MINOR_THIRD_SEMITONES = 3;
const MAJOR_THIRD_SEMITONES = 4;
const FIFTH_SEMITONES = 7;
const LOWEST_CHORD_ROOT_MIDI = 52;

export interface PatternNote {
    readonly step: number;
    readonly steps: number;
    readonly symbol: string;
}

export interface Chord {
    readonly rootMidi: number;
    readonly tones: readonly number[];
}

function accidentalSemitones(accidental: string): number {
    if (accidental === SHARP) return SHARP_SEMITONES;
    return accidental === FLAT ? FLAT_SEMITONES : NATURAL_SEMITONES;
}

export function midiOf(noteName: string): number {
    const match = NOTE_NAME.exec(noteName);
    if (match === null) throw new Error(`"${noteName}" is not a note name like A4, C#5 or Bb3`);
    const octave = Number(match[3]);
    return (octave + MIDI_OCTAVE_BELOW_ZERO) * SEMITONES_PER_OCTAVE + PITCH_CLASSES[match[1]] + accidentalSemitones(match[2]);
}

export function hzOf(midi: number): number {
    return A4_HZ * Math.pow(OCTAVE_RATIO, (midi - A4_MIDI) / SEMITONES_PER_OCTAVE);
}

export function chordNamed(name: string): Chord {
    const match = CHORD_NAME.exec(name);
    if (match === null) throw new Error(`"${name}" is not a chord name like Am, F or Bb`);
    const pitchClass = PITCH_CLASSES[match[1]] + accidentalSemitones(match[2]);
    const lowestPitchClass = LOWEST_CHORD_ROOT_MIDI % SEMITONES_PER_OCTAVE;
    const rootMidi = LOWEST_CHORD_ROOT_MIDI + (pitchClass - lowestPitchClass + SEMITONES_PER_OCTAVE) % SEMITONES_PER_OCTAVE;
    const third = match[3] === MINOR_SUFFIX ? MINOR_THIRD_SEMITONES : MAJOR_THIRD_SEMITONES;
    const triad = [rootMidi, rootMidi + third, rootMidi + FIFTH_SEMITONES];
    return {rootMidi, tones: [...triad, ...triad.map(tone => tone + SEMITONES_PER_OCTAVE)]};
}

function notesOf(symbols: readonly string[]): PatternNote[] {
    const notes: PatternNote[] = [];
    let open: {step: number; steps: number; symbol: string} | undefined;
    symbols.forEach((symbol, step) => {
        if (symbol === HOLD) {
            if (open !== undefined) open.steps++;
            return;
        }
        if (open !== undefined) notes.push(open);
        open = symbol === REST ? undefined : {step, steps: 1, symbol};
    });
    if (open !== undefined) notes.push(open);
    return notes;
}

export function melodyNotes(pattern: string): PatternNote[] {
    const trimmed = pattern.trim();
    return trimmed.length === 0 ? [] : notesOf(trimmed.split(TOKEN_SEPARATOR));
}

export function stepNotes(pattern: string): PatternNote[] {
    return notesOf([...pattern]);
}

export function stepCountOf(pattern: string): number {
    return [...pattern].length;
}

export function melodyStepCountOf(pattern: string): number {
    const trimmed = pattern.trim();
    return trimmed.length === 0 ? 0 : trimmed.split(TOKEN_SEPARATOR).length;
}
