import type {World} from "@jsengine/engine/core";
import {ANY_PAD, Gamepads} from "@jsengine/engine/input";
import {SwarmConfig} from "../../generated/config";
import type {RumbleConfig} from "../../generated/config";

function rumbleEveryPad(world: World, rumble: RumbleConfig): void {
    world.resources.getOrCreate(Gamepads).rumble(ANY_PAD, rumble.durationMs, rumble.strongMagnitude, rumble.weakMagnitude);
}

export function rumbleOnBomb(world: World): void {
    rumbleEveryPad(world, world.resources.get(SwarmConfig).bombRumble);
}

export function rumbleOnShipHit(world: World): void {
    rumbleEveryPad(world, world.resources.get(SwarmConfig).shipHitRumble);
}

export function rumbleOnBossDefeated(world: World): void {
    rumbleEveryPad(world, world.resources.get(SwarmConfig).bossDefeatedRumble);
}
