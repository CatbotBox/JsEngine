import {gainOfDecibels, RENDER_RATE_HZ, samplesIn} from "./renderRate";
import type {StereoBuffer} from "./stereoBuffer";

export interface GlueSettings {
    readonly thresholdDecibels: number;
    readonly ratio: number;
    readonly attackSeconds: number;
    readonly releaseSeconds: number;
}

export interface DuckSettings {
    readonly depth: number;
    readonly recoverSeconds: number;
}

const FULL = 1;
const SILENCE = 0;
const HALF = 0.5;
const PASSES_FOR_LOOP = 2;
const LOOK_AHEAD_SECONDS = 0.003;
const LIMITER_RELEASE_SECONDS = 0.12;
const DUCK_ATTACK_SECONDS = 0.006;
const DUCK_RECOVERIES = 6;

function applyGains(buffer: StereoBuffer, gains: Float32Array): void {
    for (let i = 0; i < buffer.length; i++) {
        buffer.left[i] *= gains[i];
        buffer.right[i] *= gains[i];
    }
}

export function duckUnder(buffer: StereoBuffer, hitSamples: readonly number[], duck: DuckSettings): void {
    const length = buffer.length, gains = new Float32Array(length).fill(FULL), attack = samplesIn(DUCK_ATTACK_SECONDS), span = samplesIn(duck.recoverSeconds * DUCK_RECOVERIES);
    for (const hit of hitSamples) {
        for (let i = -attack; i < span; i++) {
            const depth = i < 0 ? duck.depth * (FULL + i / attack) : duck.depth * Math.exp(-i / RENDER_RATE_HZ / duck.recoverSeconds);
            const at = (hit + i + length) % length;
            gains[at] = Math.min(gains[at], FULL - depth);
        }
    }
    applyGains(buffer, gains);
}

export function glueLoop(buffer: StereoBuffer, glue: GlueSettings): void {
    const threshold = gainOfDecibels(glue.thresholdDecibels), slope = FULL / glue.ratio - FULL, gains = new Float32Array(buffer.length);
    const rise = FULL - Math.exp(-FULL / (glue.attackSeconds * RENDER_RATE_HZ)), fall = FULL - Math.exp(-FULL / (glue.releaseSeconds * RENDER_RATE_HZ));
    let power = SILENCE;
    for (let pass = 0; pass < PASSES_FOR_LOOP; pass++) {
        for (let i = 0; i < buffer.length; i++) {
            const now = HALF * (buffer.left[i] * buffer.left[i] + buffer.right[i] * buffer.right[i]);
            power += (now > power ? rise : fall) * (now - power);
            const level = Math.sqrt(power);
            gains[i] = level > threshold ? Math.pow(level / threshold, slope) : FULL;
        }
    }
    applyGains(buffer, gains);
}

export const WrapsAround = {
    Yes: "wraps",
    No: "ends",
} as const;

export type WrapsAround = typeof WrapsAround[keyof typeof WrapsAround];

function nextLimitedSamples(needed: Float32Array, wraps: WrapsAround): Int32Array {
    const length = needed.length, next = new Int32Array(length);
    let upcoming = Infinity;
    for (let i = (wraps === WrapsAround.Yes ? 2 * length : length) - 1; i >= 0; i--) {
        const at = i % length;
        if (needed[at] < FULL) upcoming = i;
        next[at] = Math.min(upcoming - i, length);
    }
    return next;
}

export function limitPeaks(buffer: StereoBuffer, ceiling: number, wraps: WrapsAround): void {
    const length = buffer.length, window = Math.min(samplesIn(LOOK_AHEAD_SECONDS), length), release = FULL - Math.exp(-FULL / (LIMITER_RELEASE_SECONDS * RENDER_RATE_HZ));
    const needed = new Float32Array(length), held = new Float32Array(length).fill(FULL), gains = new Float32Array(length);
    for (let i = 0; i < length; i++) needed[i] = Math.min(FULL, ceiling / Math.max(ceiling, Math.abs(buffer.left[i]), Math.abs(buffer.right[i])));
    if (needed.every(value => value === FULL)) return;
    const nextLimited = nextLimitedSamples(needed, wraps);
    let gain = FULL;
    for (let pass = 0; pass < PASSES_FOR_LOOP; pass++) {
        for (let i = 0; i < length; i++) {
            let lowest = FULL;
            for (let ahead = nextLimited[i]; ahead < window; ahead += FULL + nextLimited[(i + ahead + FULL) % length]) lowest = Math.min(lowest, needed[(i + ahead) % length]);
            gain = lowest < gain ? lowest : gain + release * (lowest - gain);
            held[i] = gain;
        }
        if (wraps === WrapsAround.No) break;
    }
    const heldAt = (index: number): number => index >= 0 ? held[index] : wraps === WrapsAround.Yes ? held[index + length] : held[0];
    let total = SILENCE;
    for (let i = FULL - window; i <= 0; i++) total += heldAt(i);
    for (let i = 0; i < length; i++) {
        gains[i] = total / window;
        total += heldAt(Math.min(i + FULL, length - FULL)) - heldAt(i + FULL - window);
    }
    applyGains(buffer, gains);
}
