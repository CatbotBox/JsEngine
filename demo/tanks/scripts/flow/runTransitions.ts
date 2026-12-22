import {Resource} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import {DataAssets, dataAssetPathOf, sceneLoadInProgress, startSceneLoad} from "@jsengine/engine/scene";
import {worldTaskEntityOf} from "@jsengine/engine/tasks";
import {TanksState} from "../../generated/config";

export const FIRST_STAGE = 0;

const STATE_FILE = "assets/state.asset.json";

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

export function reloadTanksState(world: World, state: TanksState): void {
    const path = dataAssetPathOf(state);
    if (path === undefined || world.resources.get(DataAssets).reload(path) === undefined) {
        throw new Error(`TanksState has no starting values to reload: load it from ${STATE_FILE} through "resources" in jsengine.project.json`);
    }
}

export function loadTanksScene(world: World, path: string): void {
    startSceneLoad(world, world.entityManager, worldTaskEntityOf(world), path);
}

export function tanksSceneLoading(world: World): boolean {
    return sceneLoadInProgress(world, worldTaskEntityOf(world));
}
