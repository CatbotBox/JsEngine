import type {World} from "@jsengine/engine/core";
import {MarbleConfig} from "../generated/config";
import type {SparkleBurst} from "../generated/config";
import {fractionOfPercent} from "./fractions";
import {loadedSettingsOf} from "./loadedSettings";

export function fullEffectsShown(world: World): boolean {
    return loadedSettingsOf(world).fullEffects;
}

export function sparkleCountOf(world: World, burst: SparkleBurst): number {
    if (fullEffectsShown(world)) return burst.count;
    return Math.round(burst.count * world.resources.get(MarbleConfig).reducedEffects.sparkleFraction);
}

export function screenShakeFraction(world: World): number {
    return fractionOfPercent(loadedSettingsOf(world).screenShakePercent);
}
