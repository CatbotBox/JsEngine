import {Resource} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import {DataAssets, dataAssetPathOf, SceneLoadCancelledError, SceneLoader} from "@jsengine/engine/scene";
import {TanksState} from "../../generated/config";

const STATE_FILE = "assets/state.asset.json";

export class TanksRunRequests extends Resource {
    public start = false;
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

export function loadSceneLoggingFailures(world: World, path: string): Promise<void> {
    return world.resources.get(SceneLoader).load(path)
        .then(() => undefined)
        .catch(error => {
            if (!(error instanceof SceneLoadCancelledError)) console.error(`Tanks could not load the scene ${path}`, error);
        });
}
