import type {Resource, World} from "@jsengine/engine/core";
import {DataAssets, dataAssetPathOf, SceneLoadCancelledError, SceneLoader} from "@jsengine/engine/scene";
import {MarbleConfig, MarbleMarathon, MarblePhase, MarbleState} from "../generated/config";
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

function loadScene(world: World, state: MarbleState, path: string): void {
    state.sceneLoadsPending++;
    void world.resources.get(SceneLoader).load(path)
        .catch(error => {
            if (!(error instanceof SceneLoadCancelledError)) console.error(`Marble could not load the scene ${path}`, error);
        })
        .finally(() => {
            state.sceneLoadsPending--;
        });
}

export function loadMarbleLevel(world: World, levelIndex: number): void {
    const state = world.resources.get(MarbleState), config = world.resources.get(MarbleConfig);
    const path = config.levels[levelIndex]?.scenePath;
    if (path === undefined) throw new Error(`Marble has no scene for level ${levelIndex}: list the levels under "levels" in ${MARBLE_CONFIG_FILE}`);
    recordUnfinishedAttempt(world, state);
    state.levelIndex = levelIndex;
    state.phase = MarblePhase.Loading;
    state.paused = false;
    loadScene(world, state, path);
}

export function loadMarbleTitle(world: World): void {
    const state = world.resources.get(MarbleState), config = world.resources.get(MarbleConfig), marathon = world.resources.tryGet(MarbleMarathon);
    recordUnfinishedAttempt(world, state);
    if (marathon !== undefined) marathon.active = false;
    state.phase = MarblePhase.Title;
    state.paused = false;
    loadScene(world, state, config.titleScenePath);
}
