import type {World} from "@jsengine/engine/core";
import {rumbleEveryPad} from "@jsengine/engine/input";
import {fractionBetween} from "./fractions";
import {MarbleConfig} from "../generated/resources";

const NO_RUMBLE = 0;

export function rumbleOnBump(world: World, impactUnitsPerSecond: number): void {
    const bump = world.resources.get(MarbleConfig).bumpRumble;
    const strength = fractionBetween(impactUnitsPerSecond, bump.minImpactUnitsPerSecond, bump.fullImpactUnitsPerSecond);
    if (strength > NO_RUMBLE) rumbleEveryPad(world, bump.rumble, strength);
}

export function rumbleOnFall(world: World): void {
    rumbleEveryPad(world, world.resources.get(MarbleConfig).fallRumble);
}
