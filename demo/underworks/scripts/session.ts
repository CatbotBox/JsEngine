import type {World} from "@jsengine/engine/core";
import {NetworkClient, NetworkClientState, NetworkServer} from "@jsengine/engine/network";

export const UNDERWORKS_CONFIG_FILE = "assets/config.asset.json";

export function isServing(world: World): boolean {
    return world.resources.tryGet(NetworkServer)?.isListening === true;
}

export function playsAlone(world: World): boolean {
    return !isServing(world) && world.resources.tryGet(NetworkClient)?.latestUrlOrNone === undefined;
}

export function isJoined(world: World): boolean {
    return world.resources.tryGet(NetworkClient)?.state === NetworkClientState.Connected;
}
