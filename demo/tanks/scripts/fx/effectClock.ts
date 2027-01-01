import type {World} from "@jsengine/engine/core";
import {TanksState} from "../../generated/resources";
import {isSolo} from "../session";
import {HitStop} from "./hitStop";

const NO_TIME = 0;

export function isSoloSimulationHeld(world: World): boolean {
    if (!isSolo(world)) return false;
    return world.resources.tryGet(TanksState)?.paused === true || world.resources.tryGet(HitStop)?.isHoldingThisFrame === true;
}

export function effectStepMs(world: World): number {
    return isSoloSimulationHeld(world) ? NO_TIME : world.time.deltaTimeMs;
}
