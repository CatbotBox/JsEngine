import type {World} from "@jsengine/engine/core";
import {MarbleMarathon} from "../generated/config";
import type {MarbleConfig, MarbleState} from "../generated/config";
import {FIRST_LEVEL_INDEX} from "./levels";
import {recordMarathonResult} from "./progress";
import {loadMarbleLevel, reloadStartingValues} from "./sceneFlow";

const MARATHON_FILE = "assets/marathon.asset.json";
const NO_MS = 0;
const NO_FALLS = 0;

export function marathonOf(world: World): MarbleMarathon | undefined {
    return world.resources.tryGet(MarbleMarathon);
}

export function marathonRunning(world: World): boolean {
    return marathonOf(world)?.active === true;
}

export function marathonFinished(config: MarbleConfig, marathon: MarbleMarathon): boolean {
    return marathon.levelsDone >= config.levels.length;
}

function levelStillRunning(marathon: MarbleMarathon, state: MarbleState): boolean {
    return marathon.levelsDone === state.levelIndex;
}

export function runningTotalMs(marathon: MarbleMarathon, state: MarbleState): number {
    return marathon.finishedMs + (levelStillRunning(marathon, state) ? state.elapsedMs : NO_MS);
}

export function runningFalls(marathon: MarbleMarathon, state: MarbleState): number {
    return marathon.finishedFalls + (levelStillRunning(marathon, state) ? state.falls : NO_FALLS);
}

export function startMarathon(world: World): void {
    const marathon = world.resources.get(MarbleMarathon);
    reloadStartingValues(world, marathon, MARATHON_FILE);
    marathon.active = true;
    loadMarbleLevel(world, FIRST_LEVEL_INDEX);
}

export function finishMarathonLevel(world: World, config: MarbleConfig, state: MarbleState): void {
    const marathon = marathonOf(world);
    if (marathon === undefined || !marathon.active || !levelStillRunning(marathon, state)) return;
    marathon.finishedMs += state.elapsedMs;
    marathon.finishedFalls += state.falls;
    marathon.finishedGems += state.gems;
    marathon.splitsMs.push(marathon.finishedMs);
    marathon.levelsDone++;
    marathon.interstitialRemainingMs = config.marathon.interstitialMs;
    if (marathonFinished(config, marathon)) marathon.rank = recordMarathonResult(world, config, marathon);
}
