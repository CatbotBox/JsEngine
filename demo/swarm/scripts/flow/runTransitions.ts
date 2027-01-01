import {leaveCoop} from "@jsengine/engine/coop";
import {Resource} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import {loadWorldScene, reloadDataAsset} from "@jsengine/engine/scene";
import {SwarmState} from "../../generated/resources";
import {isConnectedClient} from "../session";

export const TITLE_SCENE_FILE = "scenes/title.scene.json";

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

export function showSwarmTitle(world: World): void {
    reloadDataAsset(world, world.resources.get(SwarmState));
    loadWorldScene(world, TITLE_SCENE_FILE);
}
