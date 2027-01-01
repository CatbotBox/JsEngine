import type {World} from "@jsengine/engine/core";
import {screenShakeFraction} from "./effectsLevel";
import {fractionBetween} from "./fractions";
import {MarbleConfig, MarbleState} from "../generated/resources";
import type {ShakeKick} from "../generated/resources";

const NO_SHAKE = 0;
const FULL_STRENGTH = 1;

export function shakeAmplitudeNowRad(state: MarbleState): number {
    return state.shakeRemainingMs > NO_SHAKE ? state.shakeAmplitudeRad * state.shakeRemainingMs / state.shakeDurationMs : NO_SHAKE;
}

export function startShake(world: World, kick: ShakeKick, strength: number = FULL_STRENGTH): void {
    const state = world.resources.get(MarbleState), amplitude = kick.amplitudeRad * strength * world.resources.get(MarbleConfig).viewShake.scale * screenShakeFraction(world);
    if (state.paused || kick.durationMs <= NO_SHAKE || amplitude <= shakeAmplitudeNowRad(state)) return;
    state.shakeAmplitudeRad = amplitude;
    state.shakeDurationMs = kick.durationMs;
    state.shakeRemainingMs = kick.durationMs;
}

export function shakeOnBump(world: World, impactUnitsPerSecond: number): void {
    const shake = world.resources.get(MarbleConfig).viewShake;
    const strength = fractionBetween(impactUnitsPerSecond, shake.minImpactUnitsPerSecond, shake.fullImpactUnitsPerSecond);
    if (strength > NO_SHAKE) startShake(world, shake.bump, strength);
}

export function settleShake(state: MarbleState, deltaMs: number): void {
    state.shakeRemainingMs = Math.max(NO_SHAKE, state.shakeRemainingMs - deltaMs);
}
