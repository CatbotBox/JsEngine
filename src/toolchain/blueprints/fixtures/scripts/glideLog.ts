import {Resource} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import {PredictionTick} from "@jsengine/engine/network";

export interface GlideRecord {
    readonly tick: number;
    readonly isResimulating: boolean;
    readonly roll: number;
    readonly die: number;
}

export class GlideLog extends Resource {
    public readonly records: GlideRecord[] = [];
}

export function recordGlide(world: World, roll: number, die: number): void {
    const prediction = world.resources.get(PredictionTick);
    world.resources.getOrCreate(GlideLog).records.push({tick: prediction.tick, isResimulating: prediction.isResimulating, roll, die});
}
