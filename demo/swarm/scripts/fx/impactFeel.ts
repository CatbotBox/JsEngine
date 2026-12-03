import {SwarmState} from "../../generated/config";
import type {ShakeKick} from "../../generated/config";

const NO_SHAKE = 0;

export function startHitStop(state: SwarmState, durationMs: number): void {
    state.hitStopRemainingMs = Math.max(state.hitStopRemainingMs, durationMs);
}

export function shakeAmplitudeNow(state: SwarmState): number {
    return state.shakeRemainingMs > 0 ? state.shakeAmplitudeUnits * state.shakeRemainingMs / state.shakeDurationMs : NO_SHAKE;
}

export function startShake(state: SwarmState, kick: ShakeKick): void {
    if (kick.durationMs <= 0 || kick.amplitudeUnits < shakeAmplitudeNow(state)) return;
    state.shakeAmplitudeUnits = kick.amplitudeUnits;
    state.shakeDurationMs = kick.durationMs;
    state.shakeRemainingMs = kick.durationMs;
}
