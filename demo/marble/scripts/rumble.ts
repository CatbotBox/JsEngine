import type {World} from "@jsengine/engine/core";
import {ANY_PAD, Gamepads} from "@jsengine/engine/input";
import {fractionBetween} from "./fractions";
import {MarbleConfig} from "../generated/config";
import type {RumbleConfig} from "../generated/config";

const NO_RUMBLE = 0;
const FULL_STRENGTH = 1;

function rumbleEveryPad(world: World, rumble: RumbleConfig, strength: number): void {
    world.resources.getOrCreate(Gamepads).rumble(ANY_PAD, rumble.durationMs, rumble.strongMagnitude * strength, rumble.weakMagnitude * strength);
}

export function rumbleOnBump(world: World, impactUnitsPerSecond: number): void {
    const bump = world.resources.get(MarbleConfig).bumpRumble;
    const strength = fractionBetween(impactUnitsPerSecond, bump.minImpactUnitsPerSecond, bump.fullImpactUnitsPerSecond);
    if (strength > NO_RUMBLE) rumbleEveryPad(world, bump.rumble, strength);
}

export function rumbleOnFall(world: World): void {
    rumbleEveryPad(world, world.resources.get(MarbleConfig).fallRumble, FULL_STRENGTH);
}
