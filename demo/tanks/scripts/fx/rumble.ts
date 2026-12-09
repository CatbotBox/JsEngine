import type {World} from "@jsengine/engine/core";
import {ANY_PAD, Gamepads} from "@jsengine/engine/input";
import {TanksConfig} from "../../generated/config";
import type {RumbleConfig} from "../../generated/config";

export function rumbleEveryPad(world: World, rumble: RumbleConfig): void {
    if (!world.resources.get(TanksConfig).feel.rumble) return;
    world.resources.getOrCreate(Gamepads).rumble(ANY_PAD, rumble.durationMs, rumble.strongMagnitude, rumble.weakMagnitude);
}
