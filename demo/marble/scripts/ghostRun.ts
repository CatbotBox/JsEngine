import {Resource} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import {GhostRecorder} from "./ghostRecorder";
import type {GhostTrack} from "./ghostTrack";

export class RaceGhostRun extends Resource {
    public readonly recorder = new GhostRecorder();
    public racedOrUndefined: GhostTrack | undefined = undefined;
}

export function raceGhostRunOf(world: World): RaceGhostRun {
    return world.resources.tryGet(RaceGhostRun) ?? world.resources.insert(new RaceGhostRun());
}
