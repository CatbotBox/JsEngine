import {deflateRawSync} from "node:zlib";
import {App, createSystems, EntityQuery, NetworkRoles} from "../src/engine/core";
import type {ComponentCtor, Component, World} from "../src/engine/core";
import {Input, Key, NO_MODIFIERS} from "../src/engine/input";
import {
    formatNetworkStats,
    GhostSendSystem,
    NETWORK_SYSTEMS,
    NetworkClient,
    NetworkClientState,
    NetworkId,
    networkLinkSettingsOf,
    NetworkServer,
    NetworkStats,
    ServerGhosts,
    SnapshotReader,
} from "../src/engine/network";
import type {SchemaEntry} from "../src/engine/scene";
import {MemoryNetwork, memoryNetworkUrl} from "../src/engine/testing/memoryNetwork";
import {MemoryPlatform} from "../src/engine/testing/memoryPlatform";
import {nodePlatform} from "../src/hosts/terminal";
import {backendTypeNames} from "../src/toolchain/generate/reachability";
import {SWARM_PROJECT} from "../tests/support/demoProjects";
import {seededSwarmFiles} from "../tests/support/demoFrameHashLaunch";
import {pinSwarmPerfLoad, SWARM_PERF_WAVE} from "../tests/support/swarm/perfLoad";
import {pendingWorkSettled} from "../tests/support/demoFrameHashScripts";
import {Bullet} from "../demo/swarm/scripts/combat/combatComponents";
import {Enemy} from "../demo/swarm/scripts/enemies/enemyComponents";
import {Ship} from "../demo/swarm/scripts/player/shipComponents";
import {SwarmScoreboard} from "../demo/swarm/scripts/flow/flowComponents";
import {SwarmConfig, SwarmPhase, SwarmState} from "../demo/swarm/generated/config";
import {formatMs, median} from "./_harness";

const SEED = 20261113;
const NETWORK_SEED = 20261130;
const MS_PER_SECOND = 1000;
const TICKS_PER_SECOND = 60;
const TICK_MS = MS_PER_SECOND / TICKS_PER_SECOND;
const SAFE_LIVES = 99;
const SPAWNED_FRACTION_BEFORE_MEASURING = 0.6;
const MAX_WAIT_SECONDS = 90;
const MAX_WAIT_TICKS = MAX_WAIT_SECONDS * TICKS_PER_SECOND;
const MAX_JOIN_TICKS = 3 * TICKS_PER_SECOND;
const MEASURED_TICKS = 360;
const BOMB_TICK = 300;
const FIRE_AND_MOVE_KEYS: readonly Key[] = [Key.Right, Key.Up, Key.A];
const POSITION_STEPS_PER_UNIT = 32;
const ANY_FREE_PORT = 0;
const NO_BACKEND_SYSTEMS = [] as const;
const HEADLESS_HOST_SCHEMAS: readonly SchemaEntry[] = [{kind: "otherBackendTypes", names: backendTypeNames()}];
const BYTES_PER_KB = 1024;
const KB_DECIMALS = 2;
const BYTE_DECIMALS = 1;
const NO_SNAPSHOT_DUE = 0;
const TICKS_PER_SNAPSHOT = 3;
const KIND_NAMES = ["ship", "enemy", "bullet", "scoreboard"];
const KIND_COMPONENTS: readonly ComponentCtor<Component>[] = [Ship, Enemy, Bullet, SwarmScoreboard];
const KIND_ENEMY = 1;
const N0_QUANTIZED_FULL_KB = 16.6;
const N0_DELTA_PREVIOUS_MEDIAN_KB = 2.7;
const N0_DELTA_PREVIOUS_PEAK_KB = 5.6;
const N0_DEFLATED_FULL_KB = 3.8;
const N0_DEFLATED_ACKED_DELTA_MEDIAN_KB = 2.2;
const N0_MEDIAN_ENEMIES = 1484;
const N0_DELTA_ENCODE_MS = 0.02;
const N0_GATHER_MS = 0.15;

function log(message: string): void {
    process.stdout.write(message + "\n");
}

function kb(bytes: number): string {
    return (bytes / BYTES_PER_KB).toFixed(KB_DECIMALS);
}

function max(values: readonly number[]): number {
    return values.reduce((best, value) => Math.max(best, value), 0);
}

function tap(input: Input, key: Key): void {
    input.enqueue({type: "keyDown", key, repeat: false, ...NO_MODIFIERS});
    input.enqueue({type: "keyUp", key, ...NO_MODIFIERS});
}

function hold(input: Input, keys: readonly Key[]): void {
    for (const key of keys) input.enqueue({type: "keyDown", key, repeat: false, ...NO_MODIFIERS});
}

function projectPlatform(): MemoryPlatform {
    return new MemoryPlatform({fileSource: seededSwarmFiles(nodePlatform().files, SEED), inflate: nodePlatform().inflate});
}

async function startServer(network: MemoryNetwork): Promise<{world: World, url: string}> {
    const world = new App({platform: projectPlatform()}).createWorld();
    createSystems(world, NETWORK_SYSTEMS, NetworkRoles.Server);
    await SWARM_PROJECT.startProject(world, {directory: SWARM_PROJECT.directory, networkRoles: NetworkRoles.Server, hostSchemas: HEADLESS_HOST_SCHEMAS});
    const listener = world.resources.getOrCreate(NetworkServer).listen(network.serverTransport, ANY_FREE_PORT, networkLinkSettingsOf(world), network.now);
    return {world, url: memoryNetworkUrl(listener.port)};
}

async function startClient(network: MemoryNetwork): Promise<{world: World, client: NetworkClient}> {
    const world = new App({platform: projectPlatform()}).createWorld();
    const client = world.resources.insert(new NetworkClient(network.clientTransport, network.now));
    await SWARM_PROJECT.startProject(world, {directory: SWARM_PROJECT.directory, backendSystems: NO_BACKEND_SYSTEMS, hostSchemas: HEADLESS_HOST_SCHEMAS});
    return {world, client};
}

async function step(network: MemoryNetwork, worlds: readonly World[]): Promise<void> {
    network.advance(TICK_MS);
    for (const world of worlds) world.step(TICK_MS);
    await pendingWorkSettled();
}

async function reachMeasuredWave(network: MemoryNetwork, server: World, client: World): Promise<SwarmState> {
    const state = server.resources.get(SwarmState);
    for (let tick = 0; tick < MAX_JOIN_TICKS && state.phase !== SwarmPhase.Playing; tick++) await step(network, [server, client]);
    if (state.phase !== SwarmPhase.Playing) throw new Error(`Swarm did not start when the client joined (${state.phase})`);
    pinSwarmPerfLoad(server.resources.get(SwarmConfig));
    state.wave = SWARM_PERF_WAVE;
    state.lives = SAFE_LIVES;
    hold(client.resources.getOrCreate(Input), FIRE_AND_MOVE_KEYS);
    for (let tick = 0; tick < MAX_WAIT_TICKS; tick++) {
        if (state.waveEnemyTarget > 0 && state.waveEnemiesSpawned >= state.waveEnemyTarget * SPAWNED_FRACTION_BEFORE_MEASURING) return state;
        await step(network, [server, client]);
    }
    throw new Error(`wave ${SWARM_PERF_WAVE} did not spawn within ${MAX_WAIT_TICKS} ticks`);
}

class SnapshotSendTimer {
    public readonly snapshotMs: number[] = [];
    public readonly compared: number[] = [];
    public readonly stampSkipped: number[] = [];

    public constructor(world: World) {
        const system = world.getOrCreateSystem(GhostSendSystem);
        const update = system.onUpdate;
        system.onUpdate = () => {
            const startMs = performance.now();
            update.call(system);
            const elapsedMs = performance.now() - startMs;
            if (world.time.tickCount % TICKS_PER_SNAPSHOT !== NO_SNAPSHOT_DUE) return;
            const ghosts = world.resources.get(ServerGhosts);
            this.snapshotMs.push(elapsedMs);
            this.compared.push(ghosts.comparedGhosts);
            this.stampSkipped.push(ghosts.stampSkippedGhosts);
        };
    }
}

function countsIn(queries: readonly EntityQuery[]): number[] {
    return queries.map(query => query.stream({}).count());
}

class SnapshotRecord {
    public readonly bodyBytes: number[] = [];
    public readonly deflatedBytes: number[] = [];
    public readonly deltaCounts: number[] = [];
    public readonly serverGhostCounts: number[] = [];
    public readonly kindCounts = KIND_NAMES.map((): number[] => []);
    private readonly kindQueries: readonly EntityQuery[];
    private readonly reader = new SnapshotReader();

    public constructor(private readonly server: World, private readonly client: NetworkClient) {
        this.kindQueries = KIND_COMPONENTS.map(ctor => new EntityQuery(server, [ctor]));
    }

    public recordReceived(): void {
        for (const body of this.client.receivedSnapshots) {
            this.bodyBytes.push(body.length);
            this.deflatedBytes.push(deflateRawSync(body).length);
            this.deltaCounts.push(this.deltaCountOf(body));
            this.serverGhostCounts.push(this.server.resources.get(ServerGhosts).ghostCount);
            countsIn(this.kindQueries).forEach((count, kind) => this.kindCounts[kind].push(count));
        }
    }

    private deltaCountOf(body: Uint8Array): number {
        const reader = this.reader, layout = this.client.replicationLayout, wire = new Float64Array(layout.slotCount);
        reader.begin(body);
        for (let n = reader.prefabDefinitionCount(); n > 0; n--) reader.readPrefabDefinition();
        for (let n = reader.despawnedGhostCount(); n > 0; n--) reader.readDespawnedGhost();
        for (let n = reader.spawnedGhostCount(); n > 0; n--) reader.readSpawnedGhost();
        for (let n = reader.fullStateCount(); n > 0; n--) {
            for (let c = reader.readFullState(); c > 0; c--) reader.readComponentWire(reader.readComponentLayout(layout), wire);
        }
        return reader.deltaCount();
    }
}

async function main(): Promise<void> {
    const network = new MemoryNetwork({seed: NETWORK_SEED});
    const server = await startServer(network);
    const player = await startClient(network);
    player.client.connect(server.url);
    const state = await reachMeasuredWave(network, server.world, player.world);
    if (player.client.state !== NetworkClientState.Connected) throw new Error(`the player did not join (${player.client.state}: ${player.client.closeDetail})`);
    const observer = await startClient(network);
    const record = new SnapshotRecord(server.world, observer.client);
    observer.client.connect(server.url);
    const worlds = [server.world, player.world, observer.world];
    for (let join = 0; join < MAX_JOIN_TICKS && record.bodyBytes.length === 0; join++) {
        await step(network, worlds);
        record.recordReceived();
    }
    if (observer.client.state !== NetworkClientState.Connected) throw new Error(`the observer did not join (${observer.client.state}: ${observer.client.closeDetail})`);

    const input = player.world.resources.getOrCreate(Input);
    const timer = new SnapshotSendTimer(server.world);
    const stepMs: number[] = [];
    for (let measured = 0; measured < MEASURED_TICKS; measured++) {
        if (measured === BOMB_TICK) tap(input, Key.Space);
        network.advance(TICK_MS);
        const startMs = performance.now();
        server.world.step(TICK_MS);
        stepMs.push(performance.now() - startMs);
        player.world.step(TICK_MS);
        observer.world.step(TICK_MS);
        record.recordReceived();
        await pendingWorkSettled();
    }
    if (observer.client.state !== NetworkClientState.Connected) throw new Error(`the observer dropped (${observer.client.closeReason}: ${observer.client.closeDetail})`);
    const {bodyBytes, deflatedBytes, deltaCounts, serverGhostCounts, kindCounts} = record;
    const steadyDeltaCounts = deltaCounts.slice(1);
    const ghostKinds = countsIn(KIND_COMPONENTS.map(ctor => new EntityQuery(server.world, [ctor, NetworkId])));

    const steady = bodyBytes.slice(1), steadyDeflated = deflatedBytes.slice(1);
    const enemies = median(kindCounts[KIND_ENEMY]);
    log(`swarm wave ${state.wave}, headless server world (Server role, seed ${SEED}), ${MEASURED_TICKS} ticks at ${TICKS_PER_SECOND} Hz, bomb at tick ${BOMB_TICK}, `
        + `a player firing and moving its predicted ship and an observer that joins at the measured wave, both full Swarm clients over MemoryNetwork, `
        + `positionQuantizeStep 1/${POSITION_STEPS_PER_UNIT} from assets/network.asset.json, ${bodyBytes.length} snapshots to the observer`);
    log(`ghosts per snapshot (median / peak): server ${median(serverGhostCounts)} / ${max(serverGhostCounts)}, `
        + `${KIND_NAMES.map((name, kind) => `${name} ${median(kindCounts[kind])} / ${max(kindCounts[kind])}`).join(", ")}`);
    log(`entities with a NetworkId at the end: ${KIND_NAMES.map((name, kind) => `${name} ${ghostKinds[kind]}`).join(", ")}`);
    log("");
    log("snapshot body bytes, before permessage-deflate (KB = 1024 bytes):");
    log(`  first snapshot (full: spawns + full states of ${serverGhostCounts[0]} ghosts): ${kb(bodyBytes[0])} KB, deflated ${kb(deflatedBytes[0])} KB, `
        + `${(bodyBytes[0] / serverGhostCounts[0]).toFixed(BYTE_DECIMALS)} B per ghost`);
    log(`  steady-state deltas, median / peak: ${kb(median(steady))} / ${kb(max(steady))} KB, deflated ${kb(median(steadyDeflated))} / ${kb(max(steadyDeflated))} KB, `
        + `${(median(steady) / enemies).toFixed(BYTE_DECIMALS)} B per enemy`);
    log(`  N0 prototype (same scene, ${N0_MEDIAN_ENEMIES} median enemies): quantized full ${N0_QUANTIZED_FULL_KB} KB (deflated ${N0_DEFLATED_FULL_KB}), `
        + `delta vs previous ${N0_DELTA_PREVIOUS_MEDIAN_KB} / ${N0_DELTA_PREVIOUS_PEAK_KB} KB, deflated acked delta ${N0_DEFLATED_ACKED_DELTA_MEDIAN_KB} KB`);
    log(`  changed ghosts per delta snapshot, median / peak: ${median(steadyDeltaCounts)} / ${max(steadyDeltaCounts)}, `
        + `${(median(steady) / median(steadyDeltaCounts)).toFixed(BYTE_DECIMALS)} B per changed ghost`);
    log(`  at 20 snapshots/s: ${kb(median(steady) * TICKS_PER_SECOND / TICKS_PER_SNAPSHOT)} KB/s median per client before deflate`);
    log("");
    log(`change stamps per snapshot (median): ${median(timer.compared)} ghosts compared, ${median(timer.stampSkipped)} skipped unchanged by stamp`);
    log(`server GhostSendSystem on snapshot ticks (gather, compare, encode, send; two clients): median ${formatMs(median(timer.snapshotMs))} ms, `
        + `max ${formatMs(max(timer.snapshotMs))} ms; N0 gather ${N0_GATHER_MS} ms + delta encode ${N0_DELTA_ENCODE_MS} ms`);
    log(`server world step (game + network) median ${formatMs(median(stepMs))} ms, max ${formatMs(max(stepMs))} ms`);
    log(`server stats: ${formatNetworkStats(server.world.resources.get(NetworkStats))}`);
    log(`player stats: ${formatNetworkStats(player.world.resources.get(NetworkStats))}`);
    log(`observer stats: ${formatNetworkStats(observer.world.resources.get(NetworkStats))}`);
}

void main();
