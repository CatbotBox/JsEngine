import {deflateRawSync} from "node:zlib";
import {App, EntityQuery, NetworkRoles} from "../src/engine/core";
import type {ComponentCtor, Component, World} from "../src/engine/core";
import {Input, Key, NO_MODIFIERS} from "../src/engine/input";
import {
    formatNetworkStats,
    GHOST_SCHEMA_ENTRY,
    GhostSendSystem,
    NETWORK_CONNECTION_SCHEMA_ENTRY,
    NETWORK_ID_SCHEMA_ENTRY,
    NETWORK_SETTINGS_SCHEMA_ENTRY,
    NETWORK_SYSTEMS,
    NetworkClient,
    NetworkClientState,
    NetworkId,
    NetworkServer,
    NetworkSettings,
    NetworkStats,
    ServerGhosts,
    SnapshotReader,
} from "../src/engine/network";
import {joinPath, normalizePath} from "../src/engine/platform";
import type {FileSource} from "../src/engine/platform";
import {startGame} from "../src/engine/project";
import type {SchemaEntry} from "../src/engine/scene";
import {MemoryNetwork, memoryNetworkUrl} from "../src/engine/testing/memoryNetwork";
import {MemoryPlatform} from "../src/engine/testing/memoryPlatform";
import {nodePlatform} from "../src/hosts/terminal";
import {SWARM_PROJECT} from "../tests/support/demoProjects";
import {overlaidFiles, seededSwarmFiles} from "../tests/support/demoFrameHashLaunch";
import type {TextOverlay} from "../tests/support/demoFrameHashLaunch";
import {pendingWorkSettled} from "../tests/support/demoFrameHashScripts";
import {generatedSchemas as swarmSchemas} from "../demo/swarm/generated/schemas";
import {Bullet, Enemy, Ship, Spark} from "../demo/swarm/scripts/components";
import {SwarmPhase, SwarmState} from "../demo/swarm/scripts/resources";
import {formatMs, median} from "./_harness";

interface SceneDocumentJson {
    readonly entities: {components: Record<string, unknown>}[];
}

const SEED = 20261113;
const NETWORK_SEED = 20261130;
const MS_PER_SECOND = 1000;
const TICKS_PER_SECOND = 60;
const TICK_MS = MS_PER_SECOND / TICKS_PER_SECOND;
const MEASURED_WAVE = 10;
const SAFE_LIVES = 99;
const SPAWNED_FRACTION_BEFORE_MEASURING = 0.6;
const MAX_WAIT_SECONDS = 90;
const MAX_WAIT_TICKS = MAX_WAIT_SECONDS * TICKS_PER_SECOND;
const MAX_JOIN_TICKS = TICKS_PER_SECOND;
const MEASURED_TICKS = 360;
const BOMB_TICK = 300;
const FIRE_AND_MOVE_KEYS: readonly Key[] = [Key.Right, Key.Up, Key.A];
const POSITION_STEPS_PER_UNIT = 32;
const POSITION_QUANTIZE_STEP = 1 / POSITION_STEPS_PER_UNIT;
const ANY_FREE_PORT = 0;
const GHOST_PREFABS = ["swarmer", "brute", "bullet", "spark", "ship"];
const GHOST_FIELDS = {mode: "Interpolated"};
const ROOT_ENTITY = 0;
const NETWORK_SCHEMAS: readonly SchemaEntry[] = [GHOST_SCHEMA_ENTRY, NETWORK_ID_SCHEMA_ENTRY, NETWORK_SETTINGS_SCHEMA_ENTRY, NETWORK_CONNECTION_SCHEMA_ENTRY];
const BYTES_PER_KB = 1024;
const KB_DECIMALS = 2;
const BYTE_DECIMALS = 1;
const NO_SNAPSHOT_DUE = 0;
const TICKS_PER_SNAPSHOT = 3;
const KIND_NAMES = ["ship", "enemy", "bullet", "spark"];
const KIND_COMPONENTS: readonly ComponentCtor<Component>[] = [Ship, Enemy, Bullet, Spark];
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

function ghostPrefabText(text: string): string {
    const document = JSON.parse(text) as SceneDocumentJson;
    document.entities[ROOT_ENTITY].components.Ghost = GHOST_FIELDS;
    return JSON.stringify(document);
}

function networkedSwarmFiles(files: FileSource): FileSource {
    const overlays = new Map<string, TextOverlay>();
    for (const name of GHOST_PREFABS) overlays.set(normalizePath(joinPath(SWARM_PROJECT.directory, `prefabs/${name}.prefab.json`)), ghostPrefabText);
    return overlaidFiles(seededSwarmFiles(files, SEED), overlays);
}

function quantizedSettings(): NetworkSettings {
    const settings = new NetworkSettings();
    settings.positionQuantizeStep = POSITION_QUANTIZE_STEP;
    return settings;
}

function tap(input: Input, key: Key): void {
    input.enqueue({type: "keyDown", key, repeat: false, ...NO_MODIFIERS});
    input.enqueue({type: "keyUp", key, ...NO_MODIFIERS});
}

function hold(input: Input, keys: readonly Key[]): void {
    for (const key of keys) input.enqueue({type: "keyDown", key, repeat: false, ...NO_MODIFIERS});
}

async function startServer(app: App, network: MemoryNetwork): Promise<{world: World, url: string}> {
    const world = app.createWorld();
    const settings = world.resources.insert(quantizedSettings());
    await SWARM_PROJECT.startProject(world, {
        directory: SWARM_PROJECT.directory,
        backendSystems: NETWORK_SYSTEMS,
        hostSchemas: [...SWARM_PROJECT.cells.schemas, ...NETWORK_SCHEMAS],
        networkRoles: NetworkRoles.Server,
    });
    const listener = world.resources.getOrCreate(NetworkServer).listen(network.serverTransport, ANY_FREE_PORT, settings.linkSettings(), network.now);
    return {world, url: memoryNetworkUrl(listener.port)};
}

async function startClient(app: App, network: MemoryNetwork): Promise<{world: World, client: NetworkClient}> {
    const world = app.createWorld();
    world.resources.insert(quantizedSettings());
    await startGame(world, {
        directory: SWARM_PROJECT.directory,
        schemas: swarmSchemas,
        hostSchemas: [...SWARM_PROJECT.cells.schemas, ...NETWORK_SCHEMAS],
        systems: NETWORK_SYSTEMS,
        networkRoles: NetworkRoles.Client,
    });
    const client = world.resources.insert(new NetworkClient(network.clientTransport, network.now));
    return {world, client};
}

async function reachMeasuredWave(world: World): Promise<SwarmState> {
    const input = world.resources.getOrCreate(Input);
    const state = world.resources.get(SwarmState);
    world.step(TICK_MS);
    tap(input, Key.Enter);
    world.step(TICK_MS);
    await pendingWorkSettled();
    world.step(TICK_MS);
    if (state.phase !== SwarmPhase.Playing) throw new Error(`Swarm did not start (${state.phase})`);
    state.wave = MEASURED_WAVE;
    state.lives = SAFE_LIVES;
    hold(input, FIRE_AND_MOVE_KEYS);
    for (let tick = 0; tick < MAX_WAIT_TICKS; tick++) {
        if (state.waveEnemyTarget > 0 && state.waveEnemiesSpawned >= state.waveEnemyTarget * SPAWNED_FRACTION_BEFORE_MEASURING) return state;
        world.step(TICK_MS);
    }
    throw new Error(`wave ${MEASURED_WAVE} did not spawn within ${MAX_WAIT_TICKS} ticks`);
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
    const app = new App({platform: new MemoryPlatform({fileSource: networkedSwarmFiles(nodePlatform().files)})});
    const server = await startServer(app, network);
    const state = await reachMeasuredWave(server.world);
    const {world: clientWorld, client} = await startClient(app, network);
    const record = new SnapshotRecord(server.world, client);
    client.connect(server.url);
    for (let join = 0; join < MAX_JOIN_TICKS && record.bodyBytes.length === 0; join++) {
        network.advance(TICK_MS);
        server.world.step(TICK_MS);
        clientWorld.step(TICK_MS);
        record.recordReceived();
    }
    if (client.state !== NetworkClientState.Connected) throw new Error(`the client did not join (${client.state}: ${client.closeDetail})`);
    await pendingWorkSettled();

    const input = server.world.resources.getOrCreate(Input);
    const timer = new SnapshotSendTimer(server.world);
    const stepMs: number[] = [];
    for (let measured = 0; measured < MEASURED_TICKS; measured++) {
        if (measured === BOMB_TICK) tap(input, Key.Space);
        network.advance(TICK_MS);
        const startMs = performance.now();
        server.world.step(TICK_MS);
        stepMs.push(performance.now() - startMs);
        clientWorld.step(TICK_MS);
        record.recordReceived();
    }
    if (client.state !== NetworkClientState.Connected) throw new Error(`the client dropped (${client.closeReason}: ${client.closeDetail})`);
    const {bodyBytes, deflatedBytes, deltaCounts, serverGhostCounts, kindCounts} = record;
    const steadyDeltaCounts = deltaCounts.slice(1);
    const ghostKinds = countsIn(KIND_COMPONENTS.map(ctor => new EntityQuery(server.world, [ctor, NetworkId])));

    const steady = bodyBytes.slice(1), steadyDeflated = deflatedBytes.slice(1);
    const enemies = median(kindCounts[KIND_ENEMY]);
    log(`swarm wave ${state.wave}, headless server world (Server role, seed ${SEED}), ${MEASURED_TICKS} ticks at ${TICKS_PER_SECOND} Hz, bomb at tick ${BOMB_TICK}, `
        + `one client over MemoryNetwork (NETWORK_SYSTEMS only), positionQuantizeStep 1/${POSITION_STEPS_PER_UNIT}, ${bodyBytes.length} snapshots`);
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
    log(`server GhostSendSystem on snapshot ticks (gather, compare, encode, send; one client): median ${formatMs(median(timer.snapshotMs))} ms, `
        + `max ${formatMs(max(timer.snapshotMs))} ms; N0 gather ${N0_GATHER_MS} ms + delta encode ${N0_DELTA_ENCODE_MS} ms`);
    log(`server world step (game + network) median ${formatMs(median(stepMs))} ms, max ${formatMs(max(stepMs))} ms`);
    log(`server stats: ${formatNetworkStats(server.world.resources.get(NetworkStats))}`);
    log(`client stats: ${formatNetworkStats(clientWorld.resources.get(NetworkStats))}`);
}

void main();
