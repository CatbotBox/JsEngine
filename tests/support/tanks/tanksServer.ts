import {App, createSystems, NetworkRoles} from "../../../src/engine/core";
import type {World} from "../../../src/engine/core";
import {NETWORK_SYSTEMS, networkLinkSettingsOf, NetworkServer} from "../../../src/engine/network";
import type {PlatformMatchHost} from "../../../src/engine/platform";
import type {SchemaEntry} from "../../../src/engine/scene";
import {MemoryNetwork, memoryNetworkUrl} from "../../../src/engine/testing/memoryNetwork";
import {backendTypeNames} from "../../../src/toolchain/generate/reachability";
import {TANKS_PROJECT} from "../demoProjects";
import {ServerMode, TanksConfig} from "../../../demo/tanks/generated/resources";
import {projectPlatform} from "./tanksDriver";

const ANY_FREE_PORT = 0;
const SERVER_HOST_SCHEMAS: readonly SchemaEntry[] = [{kind: "otherBackendTypes", names: backendTypeNames()}];

export interface TanksServer {
    readonly world: World;
    readonly url: string;
}

export async function startTanksServer(network: MemoryNetwork, mode: ServerMode, matchHost?: PlatformMatchHost): Promise<TanksServer> {
    const world = new App({platform: projectPlatform(matchHost)}).createWorld();
    createSystems(world, NETWORK_SYSTEMS, NetworkRoles.Server);
    await TANKS_PROJECT.startProject(world, {directory: TANKS_PROJECT.directory, networkRoles: NetworkRoles.Server, hostSchemas: SERVER_HOST_SCHEMAS});
    world.resources.get(TanksConfig).online.serverMode = mode;
    const listener = world.resources.getOrCreate(NetworkServer).listen(network.serverTransport, ANY_FREE_PORT, networkLinkSettingsOf(world), network.now);
    return {world, url: memoryNetworkUrl(listener.port)};
}
