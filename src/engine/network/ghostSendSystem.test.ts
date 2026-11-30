import {describe, expect, test} from "../testing/harness";
import {EntityCommandBufferSystem} from "../core";
import type {Entity, World} from "../core";
import {parseSceneDocument, SCENE_DOCUMENT_FORMAT, SCENE_DOCUMENT_VERSION, FIRST_SCENE_ENTITY_ID} from "../scene/sceneDocument";
import {deserializeInto} from "../scene/sceneSerialization";
import {LocalPosition} from "../translation/localPosition";
import {
    Beacon,
    consoleMessagesDuring,
    DRONE_PREFAB_PATH,
    networkIdsIn,
    ReplicationRig,
    replicationRegistry,
    ROCK_PREFAB_PATH,
    spawnPrefab,
} from "../testing/replicationRig";
import {GhostSendSystem} from "./ghostSendSystem";
import {NO_NETWORK_CONNECTION_ID} from "./networkConnection";
import {NetworkId, NO_NETWORK_ID} from "./networkId";
import {DEFAULT_NETWORK_LINK_SETTINGS, NetworkLink, NetworkLinkState} from "./networkLink";
import {NETWORK_PROTOCOL_VERSION, NetworkMessageCodec, NetworkMessageKind} from "./networkMessages";
import {NetworkSettings} from "./networkSettings";
import {replicationLayoutOf} from "./replicationLayout";
import type {ReplicationLayout} from "./replicationLayout";
import {ServerGhosts} from "./serverGhosts";
import {SnapshotReader} from "./snapshotCodec";
import {ticksPerSnapshot} from "./snapshotCadence";

interface ReceivedGhostState {
    readonly id: number;
    readonly components: Readonly<Record<string, number[]>>;
}

interface ReceivedSnapshot {
    readonly serverTick: number;
    readonly prefabs: [number, string][];
    readonly despawned: number[];
    readonly spawned: [number, number][];
    readonly states: ReceivedGhostState[];
    readonly bytes: number;
}

const JOIN_TICKS = 20;
const SNAPSHOT_TICKS = 6;
const DEFAULT_TICKS_PER_SNAPSHOT = 3;
const FAST_SNAPSHOTS_PER_SECOND = 30;
const FAST_TICKS_PER_SNAPSHOT = 2;
const CADENCE_TICKS = 40;
const FIRST_ID = 1;
const SECOND_ID = 2;
const THIRD_ID = 3;
const FOURTH_ID = 4;
const DRONE_PREFAB = 0;
const ROCK_PREFAB = 1;
const SMALL_MESSAGE_CAP_BYTES = 64;
const FRAME_HEADER_BYTES = 1;
const CROWD_SIZE = 10;
const PERF_GHOSTS = 2000;
const PERF_SNAPSHOTS = 10;
const DRONE_X = 4;
const DRONE_Y = -2.5;
const DRONE_Z = 0.25;
const RAISED_LEVEL = 9;
const MS_DIGITS = 3;
const MS_PER_SECOND = 1000;
const SIXTY_HZ = 60;
const THIRTY_HZ = 30;
const SIXTY_HZ_TICK_MS = MS_PER_SECOND / SIXTY_HZ;
const THIRTY_HZ_TICK_MS = MS_PER_SECOND / THIRTY_HZ;
const TWENTY_PER_SECOND = 20;
const SEVEN_PER_SECOND = 7;
const THOUSAND_PER_SECOND = 1000;
const SEVEN_PER_SECOND_AT_SIXTY_HZ_TICKS = 9;
const TEN_PER_SECOND = 10;
const TEN_PER_SECOND_AT_THIRTY_HZ_TICKS = 3;
const TWENTY_PER_SECOND_AT_THIRTY_HZ_TICKS = 2;
const EVERY_TICK = 1;
const REGISTRATION_TICKS = 2;
const PLACED_POSITION = [1, 2, 3];

class SnapshotProbe {
    public readonly snapshots: ReceivedSnapshot[] = [];
    public connectionId = NO_NETWORK_CONNECTION_ID;
    private readonly link: NetworkLink;
    private readonly codec = new NetworkMessageCodec();
    private readonly reader = new SnapshotReader();
    private helloSent = false;

    public constructor(rig: ReplicationRig, private readonly layout: ReplicationLayout) {
        this.link = new NetworkLink(rig.sessions.network.now);
        this.link.connect(rig.sessions.network.clientTransport, rig.server.url);
    }

    public pump(): void {
        const link = this.link;
        if (link.state === NetworkLinkState.Open && !this.helloSent) {
            this.helloSent = true;
            link.send(this.codec.encode({kind: NetworkMessageKind.Hello, protocolVersion: NETWORK_PROTOCOL_VERSION, replicationHash: this.layout.hash}));
        }
        for (let payload = link.receive(); payload !== undefined; payload = link.receive()) {
            const message = this.codec.decode(payload);
            if (message.kind === NetworkMessageKind.Welcome) this.connectionId = message.connectionId;
            if (message.kind === NetworkMessageKind.Snapshot) this.snapshots.push(this.decode(message.payload));
        }
    }

    public close(): void {
        this.link.close();
    }

    public prefabDefinitions(): [number, string][] {
        return this.snapshots.flatMap(snapshot => snapshot.prefabs);
    }

    public spawns(): [number, number][] {
        return this.snapshots.flatMap(snapshot => snapshot.spawned);
    }

    public despawns(): number[] {
        return this.snapshots.flatMap(snapshot => snapshot.despawned);
    }

    public latest(): ReceivedSnapshot {
        return this.snapshots[this.snapshots.length - 1];
    }

    private decode(body: Uint8Array): ReceivedSnapshot {
        const reader = this.reader;
        const serverTick = reader.begin(body);
        const prefabs: [number, string][] = [];
        for (let n = reader.prefabDefinitionCount(); n > 0; n--) {
            reader.readPrefabDefinition();
            prefabs.push([reader.prefabIndex, reader.prefabPath]);
        }
        const despawned: number[] = [];
        for (let n = reader.despawnedGhostCount(); n > 0; n--) despawned.push(reader.readDespawnedGhost());
        const spawned: [number, number][] = [];
        for (let n = reader.spawnedGhostCount(); n > 0; n--) {
            reader.readSpawnedGhost();
            spawned.push([reader.ghostId, reader.prefabIndex]);
        }
        const states: ReceivedGhostState[] = [];
        for (let n = reader.ghostStateCount(); n > 0; n--) {
            const components: Record<string, number[]> = {};
            for (let c = reader.readGhostState(); c > 0; c--) {
                const component = reader.readComponentLayout(this.layout);
                const slots = new Float64Array(component.slotCount);
                reader.readComponentSlots(component, slots, 0);
                components[component.schema.name] = Array.from(slots);
            }
            states.push({id: reader.ghostId, components});
        }
        reader.finish();
        return {serverTick, prefabs, despawned, spawned, states, bytes: body.length};
    }
}

function projectLayout(): ReplicationLayout {
    return replicationLayoutOf(replicationRegistry());
}

function run(rig: ReplicationRig, probes: readonly SnapshotProbe[], ticks: number): void {
    for (let i = 0; i < ticks; i++) {
        rig.tick();
        for (const probe of probes) probe.pump();
    }
}

function joinedProbe(rig: ReplicationRig): SnapshotProbe {
    const probe = new SnapshotProbe(rig, projectLayout());
    run(rig, [probe], JOIN_TICKS);
    expect(probe.connectionId === NO_NETWORK_CONNECTION_ID).toBe(false);
    return probe;
}

function destroyLater(world: World, entity: Entity): void {
    world.getOrCreateSystem(EntityCommandBufferSystem).getEntityCommandBuffer().destroyEntity(entity);
}

function networkIdOf(world: World, entity: Entity): number | undefined {
    return world.entityManager.getComponent<NetworkId>(entity, NetworkId)?.id;
}

function serverGhostsOf(rig: ReplicationRig): ServerGhosts {
    return rig.server.world.resources.get(ServerGhosts);
}

describe("snapshot cadence", () => {
    test("a snapshot goes out every round(tick rate / snapshots per second) ticks, at least every tick", () => {
        expect(ticksPerSnapshot(SIXTY_HZ_TICK_MS, TWENTY_PER_SECOND)).toBe(DEFAULT_TICKS_PER_SNAPSHOT);
        expect(ticksPerSnapshot(SIXTY_HZ_TICK_MS, FAST_SNAPSHOTS_PER_SECOND)).toBe(FAST_TICKS_PER_SNAPSHOT);
        expect(ticksPerSnapshot(SIXTY_HZ_TICK_MS, SEVEN_PER_SECOND)).toBe(SEVEN_PER_SECOND_AT_SIXTY_HZ_TICKS);
        expect(ticksPerSnapshot(THIRTY_HZ_TICK_MS, TEN_PER_SECOND)).toBe(TEN_PER_SECOND_AT_THIRTY_HZ_TICKS);
        expect(ticksPerSnapshot(THIRTY_HZ_TICK_MS, TWENTY_PER_SECOND)).toBe(TWENTY_PER_SECOND_AT_THIRTY_HZ_TICKS);
        expect(ticksPerSnapshot(SIXTY_HZ_TICK_MS, THOUSAND_PER_SECOND)).toBe(EVERY_TICK);
        expect(() => ticksPerSnapshot(SIXTY_HZ_TICK_MS, 0)).toThrow("NetworkSettings.snapshotsPerSecond must be a positive number, not 0");
    });

    test("the server sends a snapshot on every tick that is a multiple of its ticks per snapshot, numbered with its tick", () => {
        const rig = new ReplicationRig();
        const probe = joinedProbe(rig);
        run(rig, [probe], CADENCE_TICKS);
        const ticks = probe.snapshots.map(snapshot => snapshot.serverTick);
        expect(ticks.length > CADENCE_TICKS / DEFAULT_TICKS_PER_SNAPSHOT - 1).toBe(true);
        expect(ticks.every(tick => tick % DEFAULT_TICKS_PER_SNAPSHOT === 0)).toBe(true);
        expect(ticks.slice(1).every((tick, i) => tick - ticks[i] === DEFAULT_TICKS_PER_SNAPSHOT)).toBe(true);
    });

    test("NetworkSettings.snapshotsPerSecond on the server sets the cadence", () => {
        const rig = new ReplicationRig();
        rig.server.world.resources.getOrCreate(NetworkSettings).snapshotsPerSecond = FAST_SNAPSHOTS_PER_SECOND;
        const probe = joinedProbe(rig);
        run(rig, [probe], CADENCE_TICKS);
        const ticks = probe.snapshots.map(snapshot => snapshot.serverTick);
        expect(ticks.slice(1).every((tick, i) => tick - ticks[i] === FAST_TICKS_PER_SNAPSHOT)).toBe(true);
    });
});

describe("GhostSendSystem registration", () => {
    test("ghosts spawned from a prefab get NetworkIds from 1 on the tick after they appear, and ids are never reused", () => {
        const rig = new ReplicationRig();
        const world = rig.server.world;
        const drone = spawnPrefab(world, DRONE_PREFAB_PATH).root;
        const rock = spawnPrefab(world, ROCK_PREFAB_PATH).root;
        rig.tick();
        expect(networkIdsIn(world)).toEqual([]);
        rig.tick();
        expect(networkIdsIn(world)).toEqual([FIRST_ID, SECOND_ID]);
        expect([networkIdOf(world, drone)!, networkIdOf(world, rock)!].sort((a, b) => a - b)).toEqual([FIRST_ID, SECOND_ID]);
        destroyLater(world, drone);
        const later = spawnPrefab(world, DRONE_PREFAB_PATH).root;
        rig.run(REGISTRATION_TICKS);
        expect(networkIdOf(world, later)).toBe(THIRD_ID);
        expect(networkIdsIn(world)).toEqual([networkIdOf(world, rock)!, THIRD_ID].sort((a, b) => a - b));
    });

    test("a Ghost placed in a scene is logged once with its name and never replicated", () => {
        const rig = new ReplicationRig();
        const world = rig.server.world;
        const probe = joinedProbe(rig);
        const document = parseSceneDocument({format: SCENE_DOCUMENT_FORMAT, version: SCENE_DOCUMENT_VERSION, entities: [
            {id: FIRST_SCENE_ENTITY_ID, name: "Placed Ghost", enabled: true, components: {Ghost: {mode: "Interpolated"}, LocalPosition: {xyz: PLACED_POSITION}}},
        ]});
        const placed = deserializeInto(world, replicationRegistry(), document).entities[0];
        const warnings = consoleMessagesDuring("warn", () => run(rig, [probe], JOIN_TICKS));
        expect(warnings.length).toBe(1);
        expect(warnings[0].startsWith(`GhostSendSystem: "Placed Ghost" (entity ${placed}) has a Ghost but was not spawned from a prefab, so it is never replicated`)).toBe(true);
        expect(networkIdOf(world, placed)).toBe(NO_NETWORK_ID);
        expect(serverGhostsOf(rig).ghostCount).toBe(0);
        expect(probe.spawns()).toEqual([]);
        expect(probe.snapshots.every(snapshot => snapshot.states.length === 0)).toBe(true);
    });
});

describe("GhostSendSystem snapshots", () => {
    test("a state carries each replicated component the ghost has, with the server's values, in layout order", () => {
        const rig = new ReplicationRig();
        const probe = joinedProbe(rig);
        const drone = spawnPrefab(rig.server.world, DRONE_PREFAB_PATH);
        const position = drone.rootComponent(LocalPosition);
        position.x = DRONE_X;
        position.y = DRONE_Y;
        position.z = DRONE_Z;
        drone.rootComponent(Beacon).level = RAISED_LEVEL;
        spawnPrefab(rig.server.world, ROCK_PREFAB_PATH);
        run(rig, [probe], SNAPSHOT_TICKS);
        const states = probe.latest().states;
        expect(states.map(state => state.id)).toEqual([FIRST_ID, SECOND_ID]);
        expect(states[0].components).toEqual({Beacon: [RAISED_LEVEL], LocalPosition: [DRONE_X, DRONE_Y, DRONE_Z]});
        expect(Object.keys(states[0].components)).toEqual(["Beacon", "LocalPosition"]);
        expect(states[1].components).toEqual({LocalPosition: [0, 0, 0]});
    });

    test("a prefab path is defined the first time a connection needs it, then named by index, and each connection keeps its own table", () => {
        const rig = new ReplicationRig();
        const early = joinedProbe(rig);
        spawnPrefab(rig.server.world, DRONE_PREFAB_PATH);
        run(rig, [early], SNAPSHOT_TICKS);
        expect(early.prefabDefinitions()).toEqual([[DRONE_PREFAB, DRONE_PREFAB_PATH]]);
        expect(early.spawns()).toEqual([[FIRST_ID, DRONE_PREFAB]]);
        spawnPrefab(rig.server.world, DRONE_PREFAB_PATH);
        run(rig, [early], SNAPSHOT_TICKS);
        spawnPrefab(rig.server.world, ROCK_PREFAB_PATH);
        run(rig, [early], SNAPSHOT_TICKS);
        expect(early.prefabDefinitions()).toEqual([[DRONE_PREFAB, DRONE_PREFAB_PATH], [ROCK_PREFAB, ROCK_PREFAB_PATH]]);
        expect(early.spawns()).toEqual([[FIRST_ID, DRONE_PREFAB], [SECOND_ID, DRONE_PREFAB], [THIRD_ID, ROCK_PREFAB]]);
        const late = new SnapshotProbe(rig, projectLayout());
        run(rig, [early, late], JOIN_TICKS);
        const firstWithGhosts = late.snapshots.find(snapshot => snapshot.spawned.length > 0)!;
        expect(firstWithGhosts.prefabs).toEqual([[DRONE_PREFAB, DRONE_PREFAB_PATH], [ROCK_PREFAB, ROCK_PREFAB_PATH]]);
        expect(firstWithGhosts.spawned).toEqual([[FIRST_ID, DRONE_PREFAB], [SECOND_ID, DRONE_PREFAB], [THIRD_ID, ROCK_PREFAB]]);
        expect(firstWithGhosts.states.map(state => state.id)).toEqual([FIRST_ID, SECOND_ID, THIRD_ID]);
        expect(late.prefabDefinitions().length).toBe(2);
        expect(early.prefabDefinitions().length).toBe(2);
        const ghosts = serverGhostsOf(rig);
        expect(ghosts.prefabIndexOf(late.connectionId, ROCK_PREFAB_PATH)).toBe(ROCK_PREFAB);
        expect([...ghosts.knownGhostIdsOf(late.connectionId)!].sort()).toEqual([FIRST_ID, SECOND_ID, THIRD_ID]);
    });

    test("a destroyed ghost is despawned in the next snapshot and leaves the states, and one that lived between two snapshots is never sent", () => {
        const rig = new ReplicationRig();
        const world = rig.server.world;
        const probe = joinedProbe(rig);
        const first = spawnPrefab(world, DRONE_PREFAB_PATH).root;
        spawnPrefab(world, DRONE_PREFAB_PATH);
        run(rig, [probe], SNAPSHOT_TICKS);
        destroyLater(world, first);
        const brief = spawnPrefab(world, ROCK_PREFAB_PATH).root;
        run(rig, [probe], 1);
        destroyLater(world, brief);
        run(rig, [probe], SNAPSHOT_TICKS);
        expect(probe.despawns()).toEqual([FIRST_ID]);
        expect(probe.spawns()).toEqual([[FIRST_ID, DRONE_PREFAB], [SECOND_ID, DRONE_PREFAB]]);
        expect(probe.prefabDefinitions()).toEqual([[DRONE_PREFAB, DRONE_PREFAB_PATH]]);
        expect(probe.latest().states.map(state => state.id)).toEqual([SECOND_ID]);
        expect(serverGhostsOf(rig).ghostCount).toBe(1);
        expect(serverGhostsOf(rig).ghostWithId(THIRD_ID)).toBeUndefined();
        spawnPrefab(world, DRONE_PREFAB_PATH);
        run(rig, [probe], SNAPSHOT_TICKS);
        expect(probe.spawns()[probe.spawns().length - 1]).toEqual([FOURTH_ID, DRONE_PREFAB]);
    });

    test("a connection's ghost state is dropped when it leaves", () => {
        const rig = new ReplicationRig();
        const probe = joinedProbe(rig);
        spawnPrefab(rig.server.world, DRONE_PREFAB_PATH);
        run(rig, [probe], SNAPSHOT_TICKS);
        const ghosts = serverGhostsOf(rig);
        expect(ghosts.trackedConnectionCount).toBe(1);
        expect([...ghosts.knownGhostIdsOf(probe.connectionId)!]).toEqual([FIRST_ID]);
        probe.close();
        run(rig, [probe], JOIN_TICKS);
        expect(rig.server.server.connectionCount).toBe(0);
        expect(ghosts.trackedConnectionCount).toBe(0);
        expect(ghosts.knownGhostIdsOf(probe.connectionId)).toBeUndefined();
    });

    test("a snapshot above the message cap is logged once per connection, not sent, and never thrown", () => {
        const rig = new ReplicationRig(undefined, {...DEFAULT_NETWORK_LINK_SETTINGS, maxMessageBytes: SMALL_MESSAGE_CAP_BYTES});
        const probe = joinedProbe(rig);
        expect(probe.snapshots.length > 0).toBe(true);
        const crowdTick = rig.server.world.time.tickCount;
        for (let i = 0; i < CROWD_SIZE; i++) spawnPrefab(rig.server.world, DRONE_PREFAB_PATH);
        const errors = consoleMessagesDuring("error", () => run(rig, [probe], JOIN_TICKS));
        expect(errors.length).toBe(1);
        expect(errors[0].startsWith(`GhostSendSystem: the snapshot for network connection ${probe.connectionId} is `)).toBe(true);
        expect(errors[0].includes(`above the ${SMALL_MESSAGE_CAP_BYTES - FRAME_HEADER_BYTES}-byte payload cap of its link`)).toBe(true);
        expect(probe.spawns()).toEqual([]);
        expect(probe.snapshots.every(snapshot => snapshot.serverTick <= crowdTick + REGISTRATION_TICKS)).toBe(true);
        expect(rig.server.server.connectionCount).toBe(1);
    });

    test("build and encode time per snapshot for 2000 ghosts and one connection (logged, not asserted)", () => {
        const rig = new ReplicationRig();
        const probe = joinedProbe(rig);
        for (let i = 0; i < PERF_GHOSTS; i++) spawnPrefab(rig.server.world, DRONE_PREFAB_PATH);
        run(rig, [probe], SNAPSHOT_TICKS);
        const world = rig.server.world;
        const system = world.getOrCreateSystem(GhostSendSystem);
        const update = system.onUpdate;
        const snapshotMs: number[] = [];
        system.onUpdate = () => {
            const startMs = performance.now();
            update.call(system);
            if (world.time.tickCount % DEFAULT_TICKS_PER_SNAPSHOT === 0) snapshotMs.push(performance.now() - startMs);
        };
        run(rig, [probe], PERF_SNAPSHOTS * DEFAULT_TICKS_PER_SNAPSHOT);
        system.onUpdate = update;
        const sorted = [...snapshotMs].sort((a, b) => a - b);
        const latest = probe.latest();
        console.log(`GhostSendSystem: ${PERF_GHOSTS} ghosts, 1 connection, ${latest.bytes}-byte snapshots: GhostSendSystem update on snapshot ticks `
            + `(gather, build, encode, send) median ${sorted[Math.floor(sorted.length / 2)].toFixed(MS_DIGITS)} ms, `
            + `min ${sorted[0].toFixed(MS_DIGITS)} ms, max ${sorted[sorted.length - 1].toFixed(MS_DIGITS)} ms over ${sorted.length} snapshots`);
        expect(latest.states.length).toBe(PERF_GHOSTS);
    });
});
