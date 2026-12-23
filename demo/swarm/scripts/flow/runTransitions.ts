import {leaveCoop} from "@jsengine/engine/coop";
import {Resource} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import {DataAssets, dataAssetPathOf, sceneLoadInProgress, startSceneLoad} from "@jsengine/engine/scene";
import {worldTaskEntityOf} from "@jsengine/engine/tasks";
import {SwarmState} from "../../generated/config";
import {isConnectedClient} from "../session";

export const TITLE_SCENE_FILE = "scenes/title.scene.json";

const STATE_FILE = "assets/state.asset.json";

export class SwarmRunRequests extends Resource {
    public restart = false;
    public returnToTitle = false;
    public startFromTitle = false;
    public restartKeyAccepted = true;
}

export function takeRestartRequest(world: World): boolean {
    const requests = world.resources.tryGet(SwarmRunRequests);
    if (requests === undefined || !requests.restart) return false;
    requests.restart = false;
    return true;
}

export function leaveRunForTitle(world: World): void {
    if (isConnectedClient(world)) leaveCoop(world);
    else world.resources.getOrCreate(SwarmRunRequests).returnToTitle = true;
}

export function reloadSwarmState(world: World, state: SwarmState): void {
    const path = dataAssetPathOf(state);
    if (path === undefined || world.resources.get(DataAssets).reload(path) === undefined) {
        throw new Error(`SwarmState has no starting values to reload: load it from ${STATE_FILE} through "resources" in jsengine.project.json`);
    }
}

export function loadSwarmScene(world: World, path: string): void {
    startSceneLoad(world, world.entityManager, worldTaskEntityOf(world), path);
}

export function swarmSceneLoading(world: World): boolean {
    return sceneLoadInProgress(world, worldTaskEntityOf(world));
}

export function showSwarmTitle(world: World): void {
    reloadSwarmState(world, world.resources.get(SwarmState));
    loadSwarmScene(world, TITLE_SCENE_FILE);
}
