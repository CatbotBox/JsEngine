import {Vec} from "@jsengine/engine/math";
import {decodeBase64, encodeBase64} from "@jsengine/engine/scene";

export interface GhostTrack {
    readonly durationMs: number;
    readonly sampleIntervalMs: number;
    readonly positionStepUnits: number;
    readonly positionSteps: Int16Array;
    readonly splits: ReadonlyMap<string, number>;
}

export interface SavedGhostTrack {
    readonly durationMs: number;
    readonly sampleIntervalMs: number;
    readonly positionStepUnits: number;
    readonly positions: string;
    readonly splits: Record<string, number>;
}

export const AXES_PER_SAMPLE = 3;
const BYTES_PER_STEP = Int16Array.BYTES_PER_ELEMENT;
const LITTLE_ENDIAN = true;
const FIRST_SAMPLE = 0;
const NEXT_SAMPLE = 1;
const X_AXIS = 0;
const Y_AXIS = 1;
const Z_AXIS = 2;
const NO_MS = 0;
const NO_SAMPLES = 0;

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isPositive(value: unknown): value is number {
    return typeof value === "number" && Number.isFinite(value) && value > NO_MS;
}

function isDuration(value: unknown): value is number {
    return typeof value === "number" && Number.isFinite(value) && value >= NO_MS;
}

export function sampleCountOf(track: GhostTrack): number {
    return track.positionSteps.length / AXES_PER_SAMPLE;
}

function bytesOfSteps(steps: Int16Array): Uint8Array {
    const bytes = new Uint8Array(steps.length * BYTES_PER_STEP), view = new DataView(bytes.buffer);
    for (let i = 0; i < steps.length; i++) view.setInt16(i * BYTES_PER_STEP, steps[i], LITTLE_ENDIAN);
    return bytes;
}

function stepsOfBytes(bytes: Uint8Array): Int16Array | undefined {
    if (bytes.length % (BYTES_PER_STEP * AXES_PER_SAMPLE) !== NO_SAMPLES) return undefined;
    const steps = new Int16Array(bytes.length / BYTES_PER_STEP), view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    for (let i = 0; i < steps.length; i++) steps[i] = view.getInt16(i * BYTES_PER_STEP, LITTLE_ENDIAN);
    return steps;
}

function decodedOrUndefined(text: string): Uint8Array | undefined {
    try {
        return decodeBase64(text);
    } catch {
        return undefined;
    }
}

function splitsOf(data: unknown): Map<string, number> | undefined {
    if (!isRecord(data)) return undefined;
    const splits = new Map<string, number>();
    for (const [checkpoint, ms] of Object.entries(data)) {
        if (!isDuration(ms)) return undefined;
        splits.set(checkpoint, ms);
    }
    return splits;
}

export function savedGhostTrackOf(track: GhostTrack): SavedGhostTrack {
    return {
        durationMs: track.durationMs,
        sampleIntervalMs: track.sampleIntervalMs,
        positionStepUnits: track.positionStepUnits,
        positions: encodeBase64(bytesOfSteps(track.positionSteps)),
        splits: Object.fromEntries(track.splits),
    };
}

export function ghostTrackOf(data: unknown): GhostTrack | undefined {
    if (!isRecord(data) || !isDuration(data.durationMs) || !isPositive(data.sampleIntervalMs) || !isPositive(data.positionStepUnits) || typeof data.positions !== "string") return undefined;
    const bytes = decodedOrUndefined(data.positions), positionSteps = bytes === undefined ? undefined : stepsOfBytes(bytes);
    const splits = splitsOf(data.splits);
    if (positionSteps === undefined || positionSteps.length === NO_SAMPLES || splits === undefined) return undefined;
    return {durationMs: data.durationMs, sampleIntervalMs: data.sampleIntervalMs, positionStepUnits: data.positionStepUnits, positionSteps, splits};
}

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
