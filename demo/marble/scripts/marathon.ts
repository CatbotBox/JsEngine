import type {World} from "@jsengine/engine/core";
import {reloadDataAsset} from "@jsengine/engine/scene";
import {MarbleConfig, MarbleMarathon} from "../generated/resources";
import type {MarbleState} from "../generated/resources";
import {marathonFirstLevel, marathonLevelCount} from "./marathonCourses";
import {sendMarathonResult} from "./onlineRecords";
import {recordMarathonResult} from "./progress";
import {loadMarbleLevel} from "./sceneFlow";

const NO_MS = 0;
const NO_FALLS = 0;

export function marathonOf(world: World): MarbleMarathon | undefined {
    return world.resources.tryGet(MarbleMarathon);
}

export function marathonRunning(world: World): boolean {
    return marathonOf(world)?.active === true;
}

export function marathonFinished(config: MarbleConfig, marathon: MarbleMarathon): boolean {
    return marathon.levelsDone >= marathonLevelCount(config, marathon.setIndex);
}

export function marathonNextLevel(config: MarbleConfig, marathon: MarbleMarathon): number {
    return marathonFirstLevel(config, marathon.setIndex) + marathon.levelsDone;
}

function levelStillRunning(config: MarbleConfig, marathon: MarbleMarathon, state: MarbleState): boolean {
    return marathonNextLevel(config, marathon) === state.levelIndex;
}

export function runningTotalMs(config: MarbleConfig, marathon: MarbleMarathon, state: MarbleState): number {
    return marathon.finishedMs + (levelStillRunning(config, marathon, state) ? state.elapsedMs : NO_MS);
}

export function runningFalls(config: MarbleConfig, marathon: MarbleMarathon, state: MarbleState): number {
    return marathon.finishedFalls + (levelStillRunning(config, marathon, state) ? state.falls : NO_FALLS);
}

export function startMarathon(world: World, setIndex: number): void {
    const marathon = world.resources.get(MarbleMarathon);
    reloadDataAsset(world, marathon);
    marathon.active = true;
    marathon.setIndex = setIndex;
    loadMarbleLevel(world, marathonFirstLevel(world.resources.get(MarbleConfig), setIndex));
}

export function restartMarathon(world: World): void {
    startMarathon(world, world.resources.get(MarbleMarathon).setIndex);
}

export function finishMarathonLevel(world: World, config: MarbleConfig, state: MarbleState): void {
    const marathon = marathonOf(world);
    if (marathon === undefined || !marathon.active || !levelStillRunning(config, marathon, state)) return;
    marathon.finishedMs += state.elapsedMs;
    marathon.finishedFalls += state.falls;
    marathon.finishedGems += state.gems;
    marathon.splitsMs.push(marathon.finishedMs);
    marathon.levelsDone++;
    marathon.interstitialRemainingMs = config.marathon.interstitialMs;
    if (!marathonFinished(config, marathon)) return;
    marathon.rank = recordMarathonResult(world, config, marathon);
    sendMarathonResult(world, marathon);
}
