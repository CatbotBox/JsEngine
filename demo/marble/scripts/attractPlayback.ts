import {Resource} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";

export class AttractPlayback extends Resource {
    public idleMs = 0;
    public playing = false;
    public waking = false;
    public runIndex = 0;
    public runMs = 0;
    public tiltForwardRad = 0;
    public tiltRightRad = 0;
}

export function attractPlaybackOf(world: World): AttractPlayback {
    return world.resources.tryGet(AttractPlayback) ?? world.resources.insert(new AttractPlayback());
}
