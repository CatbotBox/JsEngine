import {Resource} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";

export const FIRST_STAGE = 0;

export class TanksRunRequests extends Resource {
    public start = false;
    public startStage = FIRST_STAGE;
    public retry = false;
    public restartStage = false;
    public returnToTitle = false;
}

export function runRequestsOf(world: World): TanksRunRequests {
    return world.resources.getOrCreate(TanksRunRequests);
}
