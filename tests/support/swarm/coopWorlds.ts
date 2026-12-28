import {App, createSystems, NetworkRoles} from "../../../src/engine/core";
import type {World} from "../../../src/engine/core";
import {NETWORK_SYSTEMS, networkLinkSettingsOf, NetworkServer} from "../../../src/engine/network";
import type {PlatformMatchHost} from "../../../src/engine/platform";
import type {SchemaEntry} from "../../../src/engine/scene";
import {MemoryNetwork, memoryNetworkUrl} from "../../../src/engine/testing/memoryNetwork";
import {MemoryPlatform} from "../../../src/engine/testing/memoryPlatform";
import {nodePlatform} from "../../../src/hosts/terminal";
import {backendTypeNames} from "../../../src/toolchain/generate/reachability";
import {seededSwarmFiles} from "../demoFrameHashLaunch";
import {SWARM_PROJECT} from "../demoProjects";

const SEED = 20261113;
const ANY_FREE_PORT = 0;
const SERVER_HOST_SCHEMAS: readonly SchemaEntry[] = [{kind: "otherBackendTypes", names: backendTypeNames()}];

export interface SwarmServerWorld {
    readonly world: World;
    readonly server: NetworkServer;
    readonly url: string;
}

export function seededSwarmPlatform(matchHost?: PlatformMatchHost): MemoryPlatform {
    return new MemoryPlatform({fileSource: seededSwarmFiles(nodePlatform().files, SEED), inflate: nodePlatform().inflate, matchHost});
}

export async function startSwarmServerWorld(network: MemoryNetwork, matchHost?: PlatformMatchHost): Promise<SwarmServerWorld> {
    const world = new App({platform: seededSwarmPlatform(matchHost)}).createWorld();
    createSystems(world, NETWORK_SYSTEMS, NetworkRoles.Server);
    await SWARM_PROJECT.startProject(world, {directory: SWARM_PROJECT.directory, networkRoles: NetworkRoles.Server, hostSchemas: SERVER_HOST_SCHEMAS});
    const server = world.resources.getOrCreate(NetworkServer);
    const listener = server.listen(network.serverTransport, ANY_FREE_PORT, networkLinkSettingsOf(world), network.now);
    return {world, server, url: memoryNetworkUrl(listener.port)};
}
