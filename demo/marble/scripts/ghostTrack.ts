import {Vec} from "@jsengine/engine/math";
import {SAVED_AMOUNT, SAVED_TEXT, savedAs, savedGuard, savedMap, savedOr, savedRecord} from "@jsengine/engine/saveData";
import type {SavedShape} from "@jsengine/engine/saveData";
import {decodeBase64, encodeBase64} from "@jsengine/engine/scene";

export interface GhostTrack {
    readonly durationMs: number;
    readonly sampleIntervalMs: number;
    readonly positionStepUnits: number;
    readonly positionSteps: Int16Array;
    readonly splits: ReadonlyMap<string, number>;
}

export const AXES_PER_SAMPLE = 3;
const BYTES_PER_STEP = Int16Array.BYTES_PER_ELEMENT;
const LITTLE_ENDIAN = true;
const FIRST_SAMPLE = 0;
const NEXT_SAMPLE = 1;
const X_AXIS = 0;
const Y_AXIS = 1;
const Z_AXIS = 2;
const NO_SIZE = 0;
const NO_SAMPLES = 0;

export function sampleCountOf(track: GhostTrack): number {
    return track.positionSteps.length / AXES_PER_SAMPLE;
}

function bytesOfSteps(steps: Int16Array): Uint8Array {
    const bytes = new Uint8Array(steps.length * BYTES_PER_STEP), view = new DataView(bytes.buffer);
    for (let i = 0; i < steps.length; i++) view.setInt16(i * BYTES_PER_STEP, steps[i], LITTLE_ENDIAN);
    return bytes;
}

function stepsOfBytes(bytes: Uint8Array): Int16Array {
    if (bytes.length === NO_SAMPLES || bytes.length % (BYTES_PER_STEP * AXES_PER_SAMPLE) !== NO_SAMPLES) throw new Error(`${bytes.length} bytes hold no whole ghost samples`);
    const steps = new Int16Array(bytes.length / BYTES_PER_STEP), view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    for (let i = 0; i < steps.length; i++) steps[i] = view.getInt16(i * BYTES_PER_STEP, LITTLE_ENDIAN);
    return steps;
}

const STEP_SIZE = savedGuard("a number above 0", (data): data is number => typeof data === "number" && data > NO_SIZE);

const SAVED_GHOST_TRACK = savedRecord({
    durationMs: SAVED_AMOUNT,
    sampleIntervalMs: STEP_SIZE,
    positionStepUnits: STEP_SIZE,
    positions: savedAs(SAVED_TEXT, text => stepsOfBytes(decodeBase64(text)), steps => encodeBase64(bytesOfSteps(steps))),
    splits: savedOr(savedMap(SAVED_AMOUNT), () => new Map()),
});

export const GHOST_TRACK: SavedShape<GhostTrack> = savedAs(SAVED_GHOST_TRACK,
    ({positions, ...track}) => ({...track, positionSteps: positions}),
    ({positionSteps, splits, ...track}) => ({...track, positions: positionSteps, splits: new Map(splits)}));

function stepAt(track: GhostTrack, sample: number, axis: number): number {
    return track.positionSteps[sample * AXES_PER_SAMPLE + axis];
}

function unitsBetween(track: GhostTrack, before: number, after: number, fraction: number, axis: number): number {
    const from = stepAt(track, before, axis);
    return track.positionStepUnits * (from + (stepAt(track, after, axis) - from) * fraction);
}

export function placeOnTrack(track: GhostTrack, elapsedMs: number, outUnits: Vec<3>): Vec<3> {
    const lastSample = sampleCountOf(track) - NEXT_SAMPLE;
    const at = Math.max(FIRST_SAMPLE, Math.min(lastSample, elapsedMs / track.sampleIntervalMs));
    const before = Math.floor(at), after = Math.min(lastSample, before + NEXT_SAMPLE), fraction = at - before;
    return Vec.set3(outUnits, unitsBetween(track, before, after, fraction, X_AXIS), unitsBetween(track, before, after, fraction, Y_AXIS), unitsBetween(track, before, after, fraction, Z_AXIS));
}
