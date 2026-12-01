import {Resource} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import {WorldViewRect} from "@jsengine/engine/rendering";
import {LocalPosition} from "@jsengine/engine/translation";
import {HALF} from "@jsengine/engine/math";
import {SwarmConfig} from "./config";
import {isNetworked} from "./session";

export const POSITION_STRIDE = LocalPosition.f32Width;
export const POSITION_X = 0;
export const POSITION_Y = 1;
export const VISIBLE_OPACITY = 1;
export const HIDDEN_OPACITY = 0;
export const NO_EXTENT = 0;
export const ENEMY_PREFAB_FIELD = "SwarmConfig.waves.enemies[].prefab";

export class SwarmArena extends Resource {
    public readonly view = new WorldViewRect();
    public halfWidthUnits = 0;
    public halfHeightUnits = 0;
}

export function fullExtentOf(halfExtent: number): number {
    return halfExtent / HALF;
}

export function simulationStepMs(world: World): number {
    if (isNetworked(world)) return world.loopTiming.tickDeltaMs;
    return Math.min(world.time.deltaTimeMs, world.resources.get(SwarmConfig).maxSimulationStepMs);
}
