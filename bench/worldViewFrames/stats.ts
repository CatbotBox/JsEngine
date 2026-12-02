import {median} from "../_harness";
import type {Phase} from "./phases";

const P95_FRACTION = 0.95;

export interface Summary {
    readonly count: number;
    readonly medianMs: number;
    readonly p95Ms: number;
}

export interface SenderReport {
    readonly post: Summary;
    readonly backlogged: number;
    readonly missedTicks: number;
}

export interface PhaseResult {
    readonly phase: Phase;
    readonly post: Summary;
    readonly delivery: Summary;
    readonly draw: Summary;
    readonly gpuDone: Summary;
    readonly gpuBusy: Summary;
    readonly expectedFrames: number;
    readonly shownFrames: number;
    readonly superseded: number;
    readonly backlogged: number;
    readonly uiMissedTicks: number;
    readonly nestedMissedTicks: number;
    readonly errorOrUndefined?: string;
}

export const NO_SAMPLES: Summary = {count: 0, medianMs: Number.NaN, p95Ms: Number.NaN};

export function summarize(samples: readonly number[]): Summary {
    if (samples.length === 0) return NO_SAMPLES;
    const sorted = [...samples].sort((a, b) => a - b);
    const p95Index = Math.min(sorted.length - 1, Math.floor(sorted.length * P95_FRACTION));
    return {count: sorted.length, medianMs: median(sorted), p95Ms: sorted[p95Index]};
}

export function failedPhase(phase: Phase, error: string): PhaseResult {
    return {
        phase, post: NO_SAMPLES, delivery: NO_SAMPLES, draw: NO_SAMPLES, gpuDone: NO_SAMPLES, gpuBusy: NO_SAMPLES,
        expectedFrames: 0, shownFrames: 0, superseded: 0, backlogged: 0, uiMissedTicks: 0, nestedMissedTicks: 0,
        errorOrUndefined: error,
    };
}

export function errorText(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}
