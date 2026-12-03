import {Resource} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import {DataAssets, dataAssetPathOf, SceneLoadCancelledError, SceneLoader} from "@jsengine/engine/scene";
import {SwarmState} from "../../generated/config";

export const TITLE_SCENE_FILE = "scenes/title.scene.json";

const STATE_FILE = "assets/state.asset.json";

export class SwarmRunRequests extends Resource {
    public restart = false;
    public returnToTitle = false;
}

export function reloadSwarmState(world: World, state: SwarmState): void {
    const path = dataAssetPathOf(state);
    if (path === undefined || world.resources.get(DataAssets).reload(path) === undefined) {
        throw new Error(`SwarmState has no starting values to reload: load it from ${STATE_FILE} through "resources" in jsengine.project.json`);
    }
}

export function loadSceneLoggingFailures(world: World, path: string): Promise<void> {
    return world.resources.get(SceneLoader).load(path)
        .then(() => undefined)
        .catch(error => {
            if (!(error instanceof SceneLoadCancelledError)) console.error(`Swarm could not load the scene ${path}`, error);
        });
}
