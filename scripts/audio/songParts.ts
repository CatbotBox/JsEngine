export const PartKind = {
    Melody: "melody",
    HarmonyBelow: "harmonyBelow",
    Bass: "bass",
    Arpeggio: "arpeggio",
    Chords: "chords",
    Drums: "drums",
} as const;

export type PartKind = typeof PartKind[keyof typeof PartKind];

export type DrumBeat = Readonly<Record<string, string>>;

export interface PartOptions {
    readonly decibels?: number;
    readonly transposeSemitones?: number;
}

export interface NotePart extends PartOptions {
    readonly kind: typeof PartKind.Melody | typeof PartKind.HarmonyBelow | typeof PartKind.Bass | typeof PartKind.Arpeggio;
    readonly track: string;
    readonly bars: readonly string[];
}

export interface ChordPart extends PartOptions {
    readonly kind: typeof PartKind.Chords;
    readonly track: string;
    readonly bars: readonly string[];
    readonly centreMidi: number;
    readonly strumSeconds: number;
}

export interface DrumPart extends PartOptions {
    readonly kind: typeof PartKind.Drums;
    readonly bars: readonly DrumBeat[];
}

export type SongPart = NotePart | ChordPart | DrumPart;

export interface ChordOptions extends PartOptions {
    readonly centreMidi?: number;
    readonly strumSeconds?: number;
}

const PAD_CENTRE_MIDI = 62;
const NO_STRUM_SECONDS = 0;
const HELD_BAR = "x---------------";

function barsOf(bars: string | readonly string[]): readonly string[] {
    return typeof bars === "string" ? [bars] : bars;
}

export function melody(track: string, bars: readonly string[], options: PartOptions = {}): NotePart {
    return {kind: PartKind.Melody, track, bars, ...options};
}

export function harmonised(track: string, bars: readonly string[], options: PartOptions = {}): NotePart {
    return {kind: PartKind.HarmonyBelow, track, bars, ...options};
}

export function bass(track: string, bars: string | readonly string[], options: PartOptions = {}): NotePart {
    return {kind: PartKind.Bass, track, bars: barsOf(bars), ...options};
}

export function arpeggio(track: string, bars: string | readonly string[], options: PartOptions = {}): NotePart {
    return {kind: PartKind.Arpeggio, track, bars: barsOf(bars), ...options};
}

export function chords(track: string, bars: string | readonly string[], {centreMidi = PAD_CENTRE_MIDI, strumSeconds = NO_STRUM_SECONDS, ...options}: ChordOptions = {}): ChordPart {
    return {kind: PartKind.Chords, track, bars: barsOf(bars), centreMidi, strumSeconds, ...options};
}

export function pad(track: string, options: ChordOptions = {}): ChordPart {
    return chords(track, HELD_BAR, options);
}

export function drums(bars: readonly DrumBeat[], options: PartOptions = {}): DrumPart {
    return {kind: PartKind.Drums, bars, ...options};
}

export function withLanes(beat: DrumBeat, lanes: DrumBeat): DrumBeat {
    return {...beat, ...lanes};
}

export function times<T>(count: number, item: T): T[] {
    return Array.from({length: count}, () => item);
}
