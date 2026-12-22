import type {Resource, World} from "@jsengine/engine/core";
import {DataAssets, dataAssetPathOf, sceneLoadInProgress, startSceneLoad} from "@jsengine/engine/scene";
import {worldTaskEntityOf} from "@jsengine/engine/tasks";
import {MarbleConfig, MarbleMarathon, MarblePhase, MarbleState, TitleLanding} from "../generated/config";
import {recordUnfinishedAttempt} from "./progress";

const STATE_FILE = "assets/state.asset.json";
export const MARBLE_CONFIG_FILE = "assets/config.asset.json";

export function reloadStartingValues(world: World, resource: Resource, file: string): void {
    const path = dataAssetPathOf(resource);
    if (path === undefined || world.resources.get(DataAssets).reload(path) === undefined) {
        throw new Error(`The starting values in ${file} cannot be reloaded: load them through "resources" in jsengine.project.json`);
    }
}

export function reloadMarbleState(world: World, state: MarbleState): void {
    reloadStartingValues(world, state, STATE_FILE);
}

function loadScene(world: World, path: string): void {
    startSceneLoad(world, world.entityManager, worldTaskEntityOf(world), path);
}

export function marbleSceneLoading(world: World): boolean {
    return sceneLoadInProgress(world, worldTaskEntityOf(world));
}

export function loadMarbleLevel(world: World, levelIndex: number): void {
    const state = world.resources.get(MarbleState), config = world.resources.get(MarbleConfig);
    const path = config.levels[levelIndex]?.scenePath;
    if (path === undefined) throw new Error(`Marble has no scene for level ${levelIndex}: list the levels under "levels" in ${MARBLE_CONFIG_FILE}`);
    recordUnfinishedAttempt(world, state);
    state.levelIndex = levelIndex;
    state.phase = MarblePhase.Loading;
    state.paused = false;
    loadScene(world, path);
}

export function loadMarbleFrontPage(world: World): void {
    loadMarbleTitle(world);
    world.resources.get(MarbleState).titleLanding = TitleLanding.Front;
}

export function loadMarbleTitle(world: World): void {
    const state = world.resources.get(MarbleState), config = world.resources.get(MarbleConfig), marathon = world.resources.tryGet(MarbleMarathon);
    recordUnfinishedAttempt(world, state);
    state.titleLanding = marathon?.active === true ? TitleLanding.Marathon : TitleLanding.Levels;
    if (marathon !== undefined) marathon.active = false;
    state.phase = MarblePhase.Title;
    state.paused = false;
    loadScene(world, config.titleScenePath);
}
