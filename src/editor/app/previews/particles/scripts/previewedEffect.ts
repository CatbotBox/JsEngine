import {Resource} from "@jsengine/engine/core";
import type {ParticleEffect} from "@jsengine/engine/particles";

export class PreviewedEffect extends Resource {
    public effect: ParticleEffect | undefined = undefined;
    public changes = 0;
    public restarts = 0;
    public steps = 0;
    public paused = false;
    public aliveCount = 0;
    public holdsBack = false;
}
