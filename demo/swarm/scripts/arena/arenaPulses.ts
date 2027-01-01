import {Resource} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import {SwarmConfig} from "../../generated/resources";

export const NO_TIME_LEFT_MS = 0;

export class ArenaPulses extends Resource {
    public waveFlashRemainingMs = NO_TIME_LEFT_MS;
    public bossFlashRemainingMs = NO_TIME_LEFT_MS;
}

export function flashArenaForBoss(world: World): void {
    world.resources.getOrCreate(ArenaPulses).bossFlashRemainingMs = world.resources.get(SwarmConfig).hud.arenaBorder.bossFlashMs;
}
