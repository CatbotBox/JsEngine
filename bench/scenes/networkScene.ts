import {App, createSystems, NetworkRoles} from "../../src/engine/core";
import type {World} from "../../src/engine/core";
import {Input, Key, NO_MODIFIERS} from "../../src/engine/input";
import {NETWORK_SYSTEMS, NetworkClient, NetworkClientState, networkLinkSettingsOf, NetworkServer} from "../../src/engine/network";
import type {SchemaEntry} from "../../src/engine/scene";
import {MemoryNetwork, memoryNetworkUrl} from "../../src/engine/testing/memoryNetwork";
import {MemoryPlatform} from "../../src/engine/testing/memoryPlatform";
import {nodePlatform} from "../../src/hosts/terminal";
import {backendTypeNames} from "../../src/toolchain/generate/reachability";
import {SWARM_PROJECT} from "../../tests/support/demoProjects";
import {seededSwarmFiles} from "../../tests/support/demoFrameHashLaunch";
import {pinSwarmPerfLoad, SWARM_PERF_WAVE} from "../../tests/support/swarm/perfLoad";
import {SwarmConfig, SwarmPhase, SwarmState} from "../../demo/swarm/generated/resources";
import {FRAME_MS, pendingWorkSettled} from "./benchScene";
import type {BenchScene, MeasuredGame} from "./benchScene";
import type {BenchBackend} from "./benchOutput";

export const SWARM_SERVER_SEED = 20261113;
const NETWORK_SEED = 20261130;
const TICKS_PER_SECOND = 60;
const SAFE_LIVES = 99;
const SPAWNED_FRACTION_BEFORE_MEASURING = 0.6;
const MAX_WAIT_SECONDS = 90;
const MAX_WAIT_TICKS = MAX_WAIT_SECONDS * TICKS_PER_SECOND;
export const MAX_JOIN_TICKS = 3 * TICKS_PER_SECOND;
const FIRE_AND_MOVE_KEYS: readonly Key[] = [Key.Right, Key.Up, Key.A];
const ANY_FREE_PORT = 0;
const NO_BACKEND_SYSTEMS = [] as const;
const HEADLESS_HOST_SCHEMAS: readonly SchemaEntry[] = [{kind: "otherBackendTypes", names: backendTypeNames()}];
const OBSERVERS = 3;
const NO_BACKEND: readonly BenchBackend[] = ["gpu"];

export interface SwarmPlayer {
    readonly world: World;
    readonly client: NetworkClient;
}

export interface SwarmMatch {
    readonly network: MemoryNetwork;
    readonly server: {readonly world: World; readonly url: string};
    readonly player: SwarmPlayer;
    readonly state: SwarmState;
}

function hold(input: Input, keys: readonly Key[]): void {
    for (const key of keys) input.enqueue({type: "keyDown", key, repeat: false, ...NO_MODIFIERS});
}

function projectPlatform(): MemoryPlatform {
    return new MemoryPlatform({fileSource: seededSwarmFiles(nodePlatform().files, SWARM_SERVER_SEED), inflate: nodePlatform().inflate});
}

async function startServer(network: MemoryNetwork): Promise<{world: World, url: string}> {
    const world = new App({platform: projectPlatform()}).createWorld();
    createSystems(world, NETWORK_SYSTEMS, NetworkRoles.Server);
    await SWARM_PROJECT.startProject(world, {directory: SWARM_PROJECT.directory, networkRoles: NetworkRoles.Server, hostSchemas: HEADLESS_HOST_SCHEMAS});
    const listener = world.resources.getOrCreate(NetworkServer).listen(network.serverTransport, ANY_FREE_PORT, networkLinkSettingsOf(world), network.now);
    return {world, url: memoryNetworkUrl(listener.port)};
}

export async function startSwarmPlayer(network: MemoryNetwork): Promise<SwarmPlayer> {
    const world = new App({platform: projectPlatform()}).createWorld();
    const client = world.resources.insert(new NetworkClient(network.clientTransport, network.now));
    await SWARM_PROJECT.startProject(world, {directory: SWARM_PROJECT.directory, backendSystems: NO_BACKEND_SYSTEMS, hostSchemas: HEADLESS_HOST_SCHEMAS});
    return {world, client};
}

export async function stepSwarmMatch(network: MemoryNetwork, worlds: readonly World[]): Promise<void> {
    network.advance(FRAME_MS);
    for (const world of worlds) world.step(FRAME_MS);
    await pendingWorkSettled();
}

async function reachMeasuredWave(network: MemoryNetwork, server: World, client: World): Promise<SwarmState> {
    const state = server.resources.get(SwarmState);
    for (let tick = 0; tick < MAX_JOIN_TICKS && state.phase !== SwarmPhase.Playing; tick++) await stepSwarmMatch(network, [server, client]);
    if (state.phase !== SwarmPhase.Playing) throw new Error(`Swarm did not start when the client joined (${state.phase})`);
    pinSwarmPerfLoad(server.resources.get(SwarmConfig));
    state.wave = SWARM_PERF_WAVE;
    state.lives = SAFE_LIVES;
    hold(client.resources.getOrCreate(Input), FIRE_AND_MOVE_KEYS);
    for (let tick = 0; tick < MAX_WAIT_TICKS; tick++) {
        if (state.waveEnemyTarget > 0 && state.waveEnemiesSpawned >= state.waveEnemyTarget * SPAWNED_FRACTION_BEFORE_MEASURING) return state;
        await stepSwarmMatch(network, [server, client]);
    }
    throw new Error(`wave ${SWARM_PERF_WAVE} did not spawn within ${MAX_WAIT_TICKS} ticks`);
}

export async function startSwarmMatch(): Promise<SwarmMatch> {
    const network = new MemoryNetwork({seed: NETWORK_SEED}), server = await startServer(network), player = await startSwarmPlayer(network);
    player.client.connect(server.url);
    const state = await reachMeasuredWave(network, server.world, player.world);
    if (player.client.state !== NetworkClientState.Connected) throw new Error(`the player did not join (${player.client.state}: ${player.client.closeDetail})`);
    return {network, server, player, state};
}

async function startSwarmServer(): Promise<{game: MeasuredGame}> {
    const {network, server, player, state} = await startSwarmMatch(), worlds = [player.world];
    for (let observer = 0; observer < OBSERVERS; observer++) {
        const {world, client} = await startSwarmPlayer(network);
        client.connect(server.url);
        worlds.push(world);
    }
    for (let tick = 0; tick < MAX_JOIN_TICKS; tick++) await stepSwarmMatch(network, [server.world, ...worlds]);
    return {
        game: {
            get entities() {
                return server.world.enabledEntityCount;
            },
            lastFrameText: () => `wave ${state.wave}, ${state.waveEnemiesSpawned} spawned`,
            update: () => {
                network.advance(FRAME_MS);
                server.world.step(FRAME_MS);
            },
            endFrame: async () => {
                state.lives = SAFE_LIVES;
                for (const world of worlds) world.step(FRAME_MS);
                await pendingWorkSettled();
            },
        },
    };
}

export const NETWORK_SCENE: BenchScene = {name: "swarm server", backends: NO_BACKEND, start: startSwarmServer};
