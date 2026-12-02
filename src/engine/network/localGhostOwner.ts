import type {World} from "../core/world";
import {NO_GHOST_OWNER} from "./ghostOwner";
import {NetworkClient, NetworkClientState} from "./networkClient";

export function localGhostOwnerOf(world: World): number {
    const client = world.resources.tryGet(NetworkClient);
    return client !== undefined && client.state === NetworkClientState.Connected ? client.connectionId : NO_GHOST_OWNER;
}
