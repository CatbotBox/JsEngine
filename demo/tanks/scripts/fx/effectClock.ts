import type {World} from "@jsengine/engine/core";
import {TanksState} from "../../generated/config";
import {isSolo} from "../session";

const NO_TIME = 0;

export function isSoloSimulationHeld(world: World): boolean {
    return isSolo(world) && world.resources.tryGet(TanksState)?.paused === true;
}

export function effectStepMs(world: World): number {
    return isSoloSimulationHeld(world) ? NO_TIME : world.time.deltaTimeMs;
}
