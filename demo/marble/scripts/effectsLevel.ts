import type {World} from "@jsengine/engine/core";
import {particlesOf} from "@jsengine/engine/particles";
import type {ParticleEffect} from "@jsengine/engine/particles";
import {MarbleConfig} from "../generated/resources";
import {fractionOfPercent} from "./fractions";
import {loadedSettingsOf} from "./loadedSettings";

const EVERY_SPARKLE = 1;

export interface BurstOrigin {
    readonly xUnits: number;
    readonly yUnits: number;
    readonly zUnits: number;
}

export function fullEffectsShown(world: World): boolean {
    return loadedSettingsOf(world).fullEffects;
}

export function burstSparkles(world: World, burst: ParticleEffect | undefined, {xUnits, yUnits, zUnits}: BurstOrigin): void {
    const countFraction = fullEffectsShown(world) ? EVERY_SPARKLE : world.resources.get(MarbleConfig).reducedEffects.sparkleFraction;
    particlesOf(world).burst(burst, xUnits, yUnits, zUnits, {countFraction});
}

export function screenShakeFraction(world: World): number {
    return fractionOfPercent(loadedSettingsOf(world).screenShakePercent);
}
