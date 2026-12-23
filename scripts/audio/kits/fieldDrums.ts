import {snareDrum, sweptDrum} from "../drumKit";
import type {Drum} from "../drumKit";
import {samplesIn} from "../renderRate";
import type {KitPiece} from "../songArranger";
import {mixCut, StereoBuffer} from "../stereoBuffer";
import {struckModes} from "../struckModes";

const FULL = 1;
const HALF = 0.5;
const SPAN = 2;
const BUZZ_STROKES = 6;
const BUZZ_GAP_SECONDS = 0.021;
const BUZZ_FALL = 0.8;
const LINE_PLAYERS = 4;
const LINE_SPREAD_SECONDS = 0.007;
const LINE_WIDTH = 0.65;

function stacked(hits: readonly {readonly take: StereoBuffer; readonly start: number; readonly gain: number; readonly pan: number}[]): StereoBuffer {
    const length = Math.max(...hits.map(hit => samplesIn(hit.start) + hit.take.length)), mixed = new StereoBuffer(length);
    for (const {take, start, gain, pan} of hits) mixCut(mixed, take, samplesIn(start), gain, pan);
    return mixed;
}

export function drumLine(drum: Drum): Drum {
    return (velocity, noise) => stacked(Array.from({length: LINE_PLAYERS}, (_, player) => ({
        take: drum(velocity, noise), start: LINE_SPREAD_SECONDS * HALF * (noise.next() + FULL), gain: FULL / Math.sqrt(LINE_PLAYERS), pan: LINE_WIDTH * (SPAN * player / (LINE_PLAYERS - FULL) - FULL),
    })));
}

export function buzzed(drum: Drum): Drum {
    return (velocity, noise) => stacked(Array.from({length: BUZZ_STROKES}, (_, stroke) => ({
        take: drum(velocity * Math.pow(BUZZ_FALL, stroke), noise), start: stroke * BUZZ_GAP_SECONDS, gain: FULL, pan: 0,
    })));
}

export const ROPE_SNARE: Drum = snareDrum({
    toneHz: 172, overtoneRatio: 1.59, toneGain: 0.5, toneDecaySeconds: 0.034, wireHz: 2700, wireResonance: 0.55, wireGain: 1.7, wireDecaySeconds: 0.048, airGain: 0.75, attackSeconds: 0.0005,
});
export const GREAT_DRUM: Drum = sweptDrum({startHz: 96, endHz: 47, pitchDecaySeconds: 0.05, decaySeconds: 0.2, clickGain: 0.8, clickHz: 620, clickSeconds: 0.011, drive: 1.5});
const STEEL_PLATE: Drum = (velocity, noise) => struckModes({count: 26, lowestHz: 390, highestHz: 7600, decaySeconds: 0.12, highDecaySeconds: 0.03, tiltDecibelsPerOctave: -1.5, width: 0.3}, noise).scale(velocity);

function tenorDrum(hz: number): Drum {
    return sweptDrum({startHz: hz * 1.5, endHz: hz, pitchDecaySeconds: 0.022, decaySeconds: 0.075, clickGain: 0.9, clickHz: 2600, clickSeconds: 0.005, drive: 1.2});
}

export const FIELD_DRUMS = {
    snare: {drum: drumLine(ROPE_SNARE), decibels: 0, pan: 0},
    buzz: {drum: drumLine(buzzed(ROPE_SNARE)), decibels: -4, pan: 0},
    great: {drum: GREAT_DRUM, decibels: -5, pan: 0},
    tenorA: {drum: tenorDrum(232), decibels: -4, pan: -0.6},
    tenorB: {drum: tenorDrum(184), decibels: -4, pan: -0.2},
    tenorC: {drum: tenorDrum(146), decibels: -4, pan: 0.2},
    tenorD: {drum: tenorDrum(112), decibels: -4, pan: 0.6},
    plate: {drum: STEEL_PLATE, decibels: -4, pan: 0.3},
} satisfies Readonly<Record<string, KitPiece>>;
