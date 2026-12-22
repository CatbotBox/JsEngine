import type {World} from "@jsengine/engine/core";
import type {SwarmState} from "../../../generated/config";
import {loadSwarmScene, reloadSwarmState, SwarmRunRequests, TITLE_SCENE_FILE} from "../../flow/runTransitions";
import {isConnectedClient} from "../../session";
import {leaveCoop} from "./coopSession";

export function leaveRunForTitle(world: World, state: SwarmState): void {
    if (!isConnectedClient(world)) {
        world.resources.getOrCreate(SwarmRunRequests).returnToTitle = true;
        return;
    }
    leaveCoop(world);
    reloadSwarmState(world, state);
    loadSwarmScene(world, TITLE_SCENE_FILE);
}
