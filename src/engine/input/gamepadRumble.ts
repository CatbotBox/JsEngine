import type {World} from "../core/world";
import {ANY_PAD, Gamepads} from "./gamepads";

const FULL_STRENGTH = 1;

export interface PadRumble {
    readonly durationMs: number;
    readonly strongMagnitude: number;
    readonly weakMagnitude: number;
}

export function rumbleEveryPad(world: World, rumble: PadRumble, strength: number = FULL_STRENGTH): void {
    world.resources.getOrCreate(Gamepads).rumble(ANY_PAD, rumble.durationMs, rumble.strongMagnitude * strength, rumble.weakMagnitude * strength);
}
