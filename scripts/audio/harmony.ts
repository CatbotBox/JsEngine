import {chordNamed, midiOf} from "./musicNotation";

const CHORD_SYMBOL = /^([A-G][#b]?)(maj7|m7|m6|m9|m|7|6|add9|sus2|sus4|dim|)(?:\/([A-G][#b]?))?$/;
const SEMITONES_PER_OCTAVE = 12;
const HALF_OCTAVE = 6;
const OCTAVE_FOR_PITCH_CLASS = 4;
const LOWEST_BASS_MIDI = 28;
const MINOR_QUALITY = "m";
const FIFTH_SEMITONES = 7;
const SMALLEST_HARMONY_GAP_SEMITONES = 3;

const QUALITY_SEMITONES: Readonly<Record<string, readonly number[]>> = {
    "": [0, 4, 7],
    m: [0, 3, 7],
    7: [0, 4, 7, 10],
    m7: [0, 3, 7, 10],
    m6: [0, 3, 7, 9],
    m9: [0, 3, 7, 10, 14],
    6: [0, 4, 7, 9],
    maj7: [0, 4, 7, 11],
    add9: [0, 4, 7, 14],
    sus2: [0, 2, 7],
    sus4: [0, 5, 7],
    dim: [0, 3, 6],
};

export interface Harmony {
    readonly rootMidi: number;
    readonly bassMidi: number;
    readonly fifthMidi: number;
    readonly tones: readonly number[];
    readonly pitchClasses: readonly number[];
}

function pitchClassOf(midi: number): number {
    return ((midi % SEMITONES_PER_OCTAVE) + SEMITONES_PER_OCTAVE) % SEMITONES_PER_OCTAVE;
}

export function harmonyNamed(symbol: string): Harmony {
    const match = CHORD_SYMBOL.exec(symbol);
    if (match === null) throw new Error(`"${symbol}" is not a chord symbol like Am7, Fmaj7 or C/E`);
    const [, root, quality, slash] = match, intervals = QUALITY_SEMITONES[quality], isMinor = quality.startsWith(MINOR_QUALITY) && quality !== "maj7";
    const rootMidi = chordNamed(root + (isMinor ? MINOR_QUALITY : "")).rootMidi;
    const triad = intervals.slice(0, 3).map(interval => rootMidi + interval);
    const slashClass = slash === undefined ? pitchClassOf(rootMidi) : pitchClassOf(midiOf(`${slash}${OCTAVE_FOR_PITCH_CLASS}`));
    const bassMidi = LOWEST_BASS_MIDI + pitchClassOf(slashClass - LOWEST_BASS_MIDI) + SEMITONES_PER_OCTAVE;
    return {
        rootMidi,
        bassMidi,
        fifthMidi: bassMidi + (slash === undefined ? FIFTH_SEMITONES : pitchClassOf(rootMidi + FIFTH_SEMITONES - bassMidi)),
        tones: [...triad, ...triad.map(tone => tone + SEMITONES_PER_OCTAVE), ...triad.map(tone => tone + 2 * SEMITONES_PER_OCTAVE)],
        pitchClasses: intervals.map(interval => pitchClassOf(rootMidi + interval)),
    };
}

export function closeVoicing(harmony: Harmony, centreMidi: number): number[] {
    const lowest = centreMidi - HALF_OCTAVE;
    return harmony.pitchClasses.map(pitchClass => lowest + pitchClassOf(pitchClass - lowest)).sort((a, b) => a - b);
}

export function harmonyBelow(melodyMidi: number, harmony: Harmony): number {
    let midi = melodyMidi - SMALLEST_HARMONY_GAP_SEMITONES;
    while (!harmony.pitchClasses.includes(pitchClassOf(midi))) midi--;
    return midi;
}
