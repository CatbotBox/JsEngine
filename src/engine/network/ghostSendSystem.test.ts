import {describe, expect, test} from "../testing/harness";
import {EntityCommandBufferSystem} from "../core";
import type {Entity, World} from "../core";
import {parseSceneDocument, SCENE_DOCUMENT_FORMAT, SCENE_DOCUMENT_VERSION, FIRST_SCENE_ENTITY_ID} from "../scene/sceneDocument";
import {deserializeInto} from "../scene/sceneDeserialization";
import {LocalPosition} from "../translation/localPosition";
import {networkIdsIn, ReplicationRig, spawnPrefab} from "../testing/replicationRig";
import {consoleMessagesDuring} from "../testing/consoleCapture";
import {Beacon, PREFAB_BEACON_LEVEL, replicationRegistry} from "../testing/replicationComponents";
import {DRONE_PREFAB_PATH, ROCK_PREFAB_PATH} from "../testing/replicationPrefabs";
import {joinedProbe, runProbes, runSnapshots, serverGhostsOf, SnapshotProbe} from "../testing/snapshotProbe";
import {ghostMoverOf, NO_STEP} from "../testing/ghostMover";
import {GhostSendSystem} from "./ghostSendSystem";
import {NetworkId, NO_NETWORK_ID} from "./networkId";
import {DEFAULT_NETWORK_LINK_SETTINGS} from "./networkLink";
import type {NetworkLinkSettings} from "./networkLink";
import {NetworkSettings} from "./networkSettings";
import {NetworkStats} from "./networkStats";
import {ticksPerSnapshot} from "./snapshotCadence";

type MutableLinkSettings = {-readonly [K in keyof NetworkLinkSettings]: NetworkLinkSettings[K]};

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
const MESSAGE_KIND_BYTES = 1;
const EMPTY_INPUT_REPORT_BYTES = 2;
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
const EMPTY_SNAPSHOT_BYTES = 9;
const IDLE_ROCKS = 20;
const IDLE_SNAPSHOTS = 4;
const STEP_X_UNITS = 0.5;
const ONE_SNAPSHOT = 1;
const SPAWN_SNAPSHOTS = 2;
const CAP_BELOW_AN_EMPTY_SNAPSHOT_BYTES = 10;
const STATS_TICKS = 60;
const X_DELTA_WITH_COMPONENT_MASK_BYTES = 7;
const X_DELTA_WITHOUT_COMPONENT_MASK_BYTES = 6;

function destroyLater(world: World, entity: Entity): void {
    world.getOrCreateSystem(EntityCommandBufferSystem).getEntityCommandBuffer().destroyEntity(entity);
}

function networkIdOf(world: World, entity: Entity): number | undefined {
    return world.entityManager.getComponent<NetworkId>(entity, NetworkId)?.id;
}

function spawnedDroneProbe(rig: ReplicationRig): {probe: SnapshotProbe, drone: Entity} {
    const probe = joinedProbe(rig);
    const drone = spawnPrefab(rig.server.world, DRONE_PREFAB_PATH);
    drone.rootComponent(LocalPosition).x = DRONE_X;
    runProbes(rig, [probe], SNAPSHOT_TICKS);
    runSnapshots(rig, [probe], ONE_SNAPSHOT);
    expect(probe.spawns()).toEqual([[FIRST_ID, DRONE_PREFAB]]);
    return {probe, drone: drone.root};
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
        runProbes(rig, [probe], CADENCE_TICKS);
        const ticks = probe.snapshots.map(snapshot => snapshot.serverTick);
        expect(ticks.length > CADENCE_TICKS / DEFAULT_TICKS_PER_SNAPSHOT - 1).toBe(true);
        expect(ticks.every(tick => tick % DEFAULT_TICKS_PER_SNAPSHOT === 0)).toBe(true);
        expect(ticks.slice(1).every((tick, i) => tick - ticks[i] === DEFAULT_TICKS_PER_SNAPSHOT)).toBe(true);
    });

    test("NetworkSettings.snapshotsPerSecond on the server sets the cadence", () => {
        const rig = new ReplicationRig();
        rig.server.world.resources.getOrCreate(NetworkSettings).snapshotsPerSecond = FAST_SNAPSHOTS_PER_SECOND;
        const probe = joinedProbe(rig);
        runProbes(rig, [probe], CADENCE_TICKS);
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
        const warnings = consoleMessagesDuring("warn", () => runProbes(rig, [probe], JOIN_TICKS));
        expect(warnings.length).toBe(1);
        expect(warnings[0].startsWith(`GhostSendSystem: "Placed Ghost" (entity ${placed}) has a Ghost but was not spawned from a prefab, so it is never replicated`)).toBe(true);
        expect(networkIdOf(world, placed)).toBe(NO_NETWORK_ID);
        expect(serverGhostsOf(rig).ghostCount).toBe(0);
        expect(probe.spawns()).toEqual([]);
        expect(probe.snapshots.every(snapshot => snapshot.fullStates.length === 0 && snapshot.deltas.length === 0)).toBe(true);
    });
});

describe("GhostSendSystem snapshots", () => {
    test("a spawn carries a full state of each replicated component the ghost has, with the server's values, in layout order", () => {
        const rig = new ReplicationRig();
        const probe = joinedProbe(rig);
        const drone = spawnPrefab(rig.server.world, DRONE_PREFAB_PATH);
        const position = drone.rootComponent(LocalPosition);
        position.x = DRONE_X;
        position.y = DRONE_Y;
        position.z = DRONE_Z;
        drone.rootComponent(Beacon).level = RAISED_LEVEL;
        spawnPrefab(rig.server.world, ROCK_PREFAB_PATH);
        runProbes(rig, [probe], SNAPSHOT_TICKS);
        const spawnSnapshot = probe.snapshots.find(snapshot => snapshot.spawned.length > 0)!;
        const states = spawnSnapshot.fullStates;
        expect(states.map(state => state.id)).toEqual([FIRST_ID, SECOND_ID]);
        expect(states[0].components).toEqual({Beacon: [RAISED_LEVEL], LocalPosition: [DRONE_X, DRONE_Y, DRONE_Z]});
        expect(Object.keys(states[0].components)).toEqual(["Beacon", "LocalPosition"]);
        expect(states[1].components).toEqual({LocalPosition: [0, 0, 0]});
        expect(spawnSnapshot.deltas).toEqual([]);
    });

    test("a prefab path is defined the first time a connection needs it, then named by index, and each connection keeps its own table", () => {
        const rig = new ReplicationRig();
        const early = joinedProbe(rig);
        spawnPrefab(rig.server.world, DRONE_PREFAB_PATH);
        runProbes(rig, [early], SNAPSHOT_TICKS);
        expect(early.prefabDefinitions()).toEqual([[DRONE_PREFAB, DRONE_PREFAB_PATH]]);
        expect(early.spawns()).toEqual([[FIRST_ID, DRONE_PREFAB]]);
        spawnPrefab(rig.server.world, DRONE_PREFAB_PATH);
        runProbes(rig, [early], SNAPSHOT_TICKS);
        spawnPrefab(rig.server.world, ROCK_PREFAB_PATH);
        runProbes(rig, [early], SNAPSHOT_TICKS);
        expect(early.prefabDefinitions()).toEqual([[DRONE_PREFAB, DRONE_PREFAB_PATH], [ROCK_PREFAB, ROCK_PREFAB_PATH]]);
        expect(early.spawns()).toEqual([[FIRST_ID, DRONE_PREFAB], [SECOND_ID, DRONE_PREFAB], [THIRD_ID, ROCK_PREFAB]]);
        const late = new SnapshotProbe(rig);
        runProbes(rig, [early, late], JOIN_TICKS);
        const firstWithGhosts = late.snapshots.find(snapshot => snapshot.spawned.length > 0)!;
        expect(firstWithGhosts.prefabs).toEqual([[DRONE_PREFAB, DRONE_PREFAB_PATH], [ROCK_PREFAB, ROCK_PREFAB_PATH]]);
        expect(firstWithGhosts.spawned).toEqual([[FIRST_ID, DRONE_PREFAB], [SECOND_ID, DRONE_PREFAB], [THIRD_ID, ROCK_PREFAB]]);
        expect(firstWithGhosts.fullStates.map(state => state.id)).toEqual([FIRST_ID, SECOND_ID, THIRD_ID]);
        expect(late.prefabDefinitions().length).toBe(2);
        expect(early.prefabDefinitions().length).toBe(2);
        const ghosts = serverGhostsOf(rig);
        expect(ghosts.prefabIndexOf(late.connectionId, ROCK_PREFAB_PATH)).toBe(ROCK_PREFAB);
        expect([...ghosts.knownGhostIdsOf(late.connectionId)!].sort()).toEqual([FIRST_ID, SECOND_ID, THIRD_ID]);
    });

    test("a destroyed ghost is despawned in the next snapshot, and one that lived between two snapshots is never sent", () => {
        const rig = new ReplicationRig();
        const world = rig.server.world;
        const probe = joinedProbe(rig);
        const first = spawnPrefab(world, DRONE_PREFAB_PATH).root;
        spawnPrefab(world, DRONE_PREFAB_PATH);
        runProbes(rig, [probe], SNAPSHOT_TICKS);
        destroyLater(world, first);
        const brief = spawnPrefab(world, ROCK_PREFAB_PATH).root;
        runProbes(rig, [probe], 1);
        destroyLater(world, brief);
        runProbes(rig, [probe], SNAPSHOT_TICKS);
        expect(probe.despawns()).toEqual([FIRST_ID]);
        expect(probe.spawns()).toEqual([[FIRST_ID, DRONE_PREFAB], [SECOND_ID, DRONE_PREFAB]]);
        expect(probe.prefabDefinitions()).toEqual([[DRONE_PREFAB, DRONE_PREFAB_PATH]]);
        expect(probe.knownGhostIds()).toEqual([SECOND_ID]);
        expect([...serverGhostsOf(rig).knownGhostIdsOf(probe.connectionId)!]).toEqual([SECOND_ID]);
        expect(serverGhostsOf(rig).ghostCount).toBe(1);
        expect(serverGhostsOf(rig).ghostWithId(THIRD_ID)).toBeUndefined();
        spawnPrefab(world, DRONE_PREFAB_PATH);
        runProbes(rig, [probe], SNAPSHOT_TICKS);
        expect(probe.spawns()[probe.spawns().length - 1]).toEqual([FOURTH_ID, DRONE_PREFAB]);
    });

    test("a connection's ghost state is dropped when it leaves", () => {
        const rig = new ReplicationRig();
        const probe = joinedProbe(rig);
        spawnPrefab(rig.server.world, DRONE_PREFAB_PATH);
        runProbes(rig, [probe], SNAPSHOT_TICKS);
        const ghosts = serverGhostsOf(rig);
        expect(ghosts.trackedConnectionCount).toBe(1);
        expect([...ghosts.knownGhostIdsOf(probe.connectionId)!]).toEqual([FIRST_ID]);
        expect(ghosts.connectionGhostOf(probe.connectionId, FIRST_ID)?.ghost.id).toBe(FIRST_ID);
        probe.close();
        runProbes(rig, [probe], JOIN_TICKS);
        expect(rig.server.server.connectionCount).toBe(0);
        expect(ghosts.trackedConnectionCount).toBe(0);
        expect(ghosts.knownGhostIdsOf(probe.connectionId)).toBeUndefined();
    });

    test("ghosts above the message cap reach the connection over several snapshots, each within the cap, and nothing is logged", () => {
        const rig = new ReplicationRig(undefined, {...DEFAULT_NETWORK_LINK_SETTINGS, maxMessageBytes: SMALL_MESSAGE_CAP_BYTES});
        const probe = joinedProbe(rig);
        expect(probe.snapshots.length > 0).toBe(true);
        for (let i = 0; i < CROWD_SIZE; i++) spawnPrefab(rig.server.world, DRONE_PREFAB_PATH);
        const errors = consoleMessagesDuring("error", () => runProbes(rig, [probe], JOIN_TICKS));
        expect(errors).toEqual([]);
        const withSpawns = probe.snapshots.filter(snapshot => snapshot.spawned.length > 0);
        expect(withSpawns.length > 1).toBe(true);
        expect(probe.snapshots.every(snapshot => snapshot.bytes + MESSAGE_KIND_BYTES <= SMALL_MESSAGE_CAP_BYTES - FRAME_HEADER_BYTES)).toBe(true);
        expect(probe.knownGhostIds().length).toBe(CROWD_SIZE);
        expect(probe.prefabDefinitions()).toEqual([[DRONE_PREFAB, DRONE_PREFAB_PATH]]);
        expect(rig.server.server.connectionCount).toBe(1);
    });

    test("a snapshot whose header and despawns alone exceed the message cap is logged once per connection, not sent, and never thrown", () => {
        const settings: MutableLinkSettings = {...DEFAULT_NETWORK_LINK_SETTINGS};
        const rig = new ReplicationRig(undefined, settings);
        const probe = joinedProbe(rig);
        settings.maxMessageBytes = CAP_BELOW_AN_EMPTY_SNAPSHOT_BYTES;
        const sent = probe.snapshots.length;
        spawnPrefab(rig.server.world, DRONE_PREFAB_PATH);
        const errors = consoleMessagesDuring("error", () => runProbes(rig, [probe], JOIN_TICKS));
        expect(errors.length).toBe(1);
        expect(errors[0].startsWith(`GhostSendSystem: the snapshot for network connection ${probe.connectionId} is ${EMPTY_SNAPSHOT_BYTES + MESSAGE_KIND_BYTES + EMPTY_INPUT_REPORT_BYTES} bytes without any ghost state`)).toBe(true);
        expect(errors[0].includes(`above the ${CAP_BELOW_AN_EMPTY_SNAPSHOT_BYTES - FRAME_HEADER_BYTES}-byte payload cap of its link`)).toBe(true);
        expect(probe.snapshots.length).toBe(sent);
        expect(rig.server.world.resources.get(NetworkStats).deferredGhostCount).toBe(1);
        expect(rig.server.server.connectionCount).toBe(1);
    });

    test("build and encode time per snapshot for 2000 moving ghosts and one connection (logged, not asserted)", () => {
        const rig = new ReplicationRig();
        const probe = joinedProbe(rig);
        for (let i = 0; i < PERF_GHOSTS; i++) spawnPrefab(rig.server.world, DRONE_PREFAB_PATH);
        runProbes(rig, [probe], SNAPSHOT_TICKS);
        const spawnBytes = probe.snapshots.find(snapshot => snapshot.spawned.length > 0)!.bytes;
        const mover = ghostMoverOf(rig);
        mover.stepXUnits = STEP_X_UNITS;
        mover.writesLeft = Number.POSITIVE_INFINITY;
        const world = rig.server.world;
        const system = world.getOrCreateSystem(GhostSendSystem);
        const update = system.onUpdate;
        const snapshotMs: number[] = [];
        system.onUpdate = () => {
            const startMs = performance.now();
            update.call(system);
            if (world.time.tickCount % DEFAULT_TICKS_PER_SNAPSHOT === 0) snapshotMs.push(performance.now() - startMs);
        };
        runProbes(rig, [probe], PERF_SNAPSHOTS * DEFAULT_TICKS_PER_SNAPSHOT);
        system.onUpdate = update;
        const sorted = [...snapshotMs].sort((a, b) => a - b);
        const latest = probe.latest();
        console.log(`GhostSendSystem: ${PERF_GHOSTS} ghosts, 1 connection, ${spawnBytes}-byte spawn snapshot, ${latest.bytes}-byte delta snapshots with every ghost moving: `
            + `GhostSendSystem update on snapshot ticks (gather, compare, encode, send) median ${sorted[Math.floor(sorted.length / 2)].toFixed(MS_DIGITS)} ms, `
            + `min ${sorted[0].toFixed(MS_DIGITS)} ms, max ${sorted[sorted.length - 1].toFixed(MS_DIGITS)} ms over ${sorted.length} snapshots`);
        expect(latest.deltas.length).toBe(PERF_GHOSTS);
    });
});

describe("GhostSendSystem deltas", () => {
    test("an idle ghost costs zero bytes after its spawn: later snapshots are the empty body whatever the ghost count", () => {
        const rig = new ReplicationRig();
        const {probe} = spawnedDroneProbe(rig);
        for (let i = 0; i < IDLE_ROCKS; i++) spawnPrefab(rig.server.world, ROCK_PREFAB_PATH);
        runProbes(rig, [probe], SNAPSHOT_TICKS);
        runSnapshots(rig, [probe], ONE_SNAPSHOT);
        expect(probe.knownGhostIds().length).toBe(IDLE_ROCKS + 1);
        runSnapshots(rig, [probe], IDLE_SNAPSHOTS);
        const idle = probe.snapshots.slice(-IDLE_SNAPSHOTS);
        expect(idle.map(snapshot => snapshot.bytes)).toEqual(idle.map(() => EMPTY_SNAPSHOT_BYTES));
        expect(serverGhostsOf(rig).lastSnapshotBytes).toBe(EMPTY_SNAPSHOT_BYTES);
    });

    test("a moved ghost is sent as a delta holding its new position, and the next snapshot sends nothing for it", () => {
        const rig = new ReplicationRig();
        const {probe} = spawnedDroneProbe(rig);
        const mover = ghostMoverOf(rig);
        mover.stepXUnits = STEP_X_UNITS;
        mover.writesLeft = 1;
        runSnapshots(rig, [probe], ONE_SNAPSHOT);
        expect(probe.latest().deltas.map(delta => delta.id)).toEqual([FIRST_ID]);
        expect(probe.valuesOf(FIRST_ID).LocalPosition).toEqual([DRONE_X + STEP_X_UNITS, 0, 0]);
        runSnapshots(rig, [probe], ONE_SNAPSHOT);
        expect(probe.latest().bytes).toBe(EMPTY_SNAPSHOT_BYTES);
    });

    test("a moved x costs only its own slot, and a ghost carrying one component sends no component mask", () => {
        const rig = new ReplicationRig();
        const {probe} = spawnedDroneProbe(rig);
        spawnPrefab(rig.server.world, ROCK_PREFAB_PATH);
        runProbes(rig, [probe], SNAPSHOT_TICKS);
        runSnapshots(rig, [probe], ONE_SNAPSHOT);
        expect(probe.knownGhostIds()).toEqual([FIRST_ID, SECOND_ID]);
        const mover = ghostMoverOf(rig);
        mover.stepXUnits = STEP_X_UNITS;
        mover.writesLeft = 1;
        runSnapshots(rig, [probe], ONE_SNAPSHOT);
        const latest = probe.latest();
        expect(latest.deltas.map(delta => delta.id)).toEqual([FIRST_ID, SECOND_ID]);
        expect(probe.valuesOf(FIRST_ID)).toEqual({Beacon: [PREFAB_BEACON_LEVEL], LocalPosition: [DRONE_X + STEP_X_UNITS, 0, 0]});
        expect(probe.valuesOf(SECOND_ID)).toEqual({LocalPosition: [STEP_X_UNITS, 0, 0]});
        expect(latest.bytes).toBe(EMPTY_SNAPSHOT_BYTES + X_DELTA_WITH_COMPONENT_MASK_BYTES + X_DELTA_WITHOUT_COMPONENT_MASK_BYTES);
    });

    test("a change through a tracked component handle outside any system is found too", () => {
        const rig = new ReplicationRig();
        const {probe, drone} = spawnedDroneProbe(rig);
        rig.server.world.entityManager.getComponent<Beacon>(drone, Beacon)!.level = RAISED_LEVEL;
        runSnapshots(rig, [probe], ONE_SNAPSHOT);
        expect(probe.latest().deltas.map(delta => delta.id)).toEqual([FIRST_ID]);
        expect(probe.valuesOf(FIRST_ID).Beacon).toEqual([RAISED_LEVEL]);
    });

    test("change stamps let an untouched ghost skip the comparison, and a stamped ghost is compared even when its values did not change", () => {
        const rig = new ReplicationRig();
        const {probe} = spawnedDroneProbe(rig);
        const ghosts = serverGhostsOf(rig);
        runSnapshots(rig, [probe], ONE_SNAPSHOT);
        expect([ghosts.stampSkippedGhosts, ghosts.comparedGhosts]).toEqual([1, 0]);
        const mover = ghostMoverOf(rig);
        mover.stepXUnits = NO_STEP;
        mover.writesLeft = Number.POSITIVE_INFINITY;
        runSnapshots(rig, [probe], ONE_SNAPSHOT);
        expect([ghosts.stampSkippedGhosts, ghosts.comparedGhosts]).toEqual([0, 1]);
        expect(probe.latest().bytes).toBe(EMPTY_SNAPSHOT_BYTES);
        mover.writesLeft = 0;
        runSnapshots(rig, [probe], SPAWN_SNAPSHOTS);
        expect([ghosts.stampSkippedGhosts, ghosts.comparedGhosts]).toEqual([1, 0]);
    });

    test("a delta that was not sent is sent at the next snapshot, though the ghost did not change since: a stale baseline is always compared", () => {
        const settings: MutableLinkSettings = {...DEFAULT_NETWORK_LINK_SETTINGS};
        const rig = new ReplicationRig(undefined, settings);
        const {probe} = spawnedDroneProbe(rig);
        const ghosts = serverGhostsOf(rig);
        const mover = ghostMoverOf(rig);
        mover.stepXUnits = STEP_X_UNITS;
        mover.writesLeft = 1;
        settings.maxMessageBytes = CAP_BELOW_AN_EMPTY_SNAPSHOT_BYTES;
        const sent = probe.snapshots.length;
        const errors = consoleMessagesDuring("error", () => runSnapshots(rig, [probe], ONE_SNAPSHOT));
        expect(errors.length).toBe(1);
        expect(probe.snapshots.length).toBe(sent);
        settings.maxMessageBytes = DEFAULT_NETWORK_LINK_SETTINGS.maxMessageBytes;
        runSnapshots(rig, [probe], ONE_SNAPSHOT);
        expect([ghosts.stampSkippedGhosts, ghosts.comparedGhosts]).toEqual([0, 1]);
        expect(probe.latest().deltas.map(delta => delta.id)).toEqual([FIRST_ID]);
        expect(probe.valuesOf(FIRST_ID).LocalPosition).toEqual([DRONE_X + STEP_X_UNITS, 0, 0]);
    });

    test("a ghost whose replicated component set changed is sent as a full state listing its components", () => {
        const rig = new ReplicationRig();
        const {probe, drone} = spawnedDroneProbe(rig);
        const commands = rig.server.world.getOrCreateSystem(EntityCommandBufferSystem).getEntityCommandBuffer();
        commands.removeComponent(drone, Beacon);
        runSnapshots(rig, [probe], SPAWN_SNAPSHOTS);
        const removed = probe.snapshots.find(snapshot => snapshot.fullStates.length > 0 && snapshot.spawned.length === 0)!;
        expect(removed.fullStates).toEqual([{id: FIRST_ID, components: {LocalPosition: [DRONE_X, 0, 0]}}]);
        expect(probe.latest().bytes).toBe(EMPTY_SNAPSHOT_BYTES);
        const restored = new Beacon();
        restored.level = RAISED_LEVEL;
        rig.server.world.getOrCreateSystem(EntityCommandBufferSystem).getEntityCommandBuffer().addComponent(drone, restored);
        runSnapshots(rig, [probe], SPAWN_SNAPSHOTS);
        expect(probe.valuesOf(FIRST_ID)).toEqual({Beacon: [RAISED_LEVEL], LocalPosition: [DRONE_X, 0, 0]});
    });

    test("NetworkStats on the server counts connections, ghosts, the latest snapshot body, traffic and the round trip", () => {
        const rig = new ReplicationRig();
        const {probe} = spawnedDroneProbe(rig);
        runProbes(rig, [probe], STATS_TICKS);
        runSnapshots(rig, [probe], ONE_SNAPSHOT);
        const stats = rig.server.world.resources.get(NetworkStats);
        expect(stats.connectionCount).toBe(1);
        expect(stats.ghostCount).toBe(1);
        expect(stats.lastSnapshotBytes).toBe(probe.latest().bytes);
        expect(stats.bytesSentPerSecond > 0).toBe(true);
        expect(stats.bytesReceivedPerSecond).toBe(0);
        expect(Number.isFinite(stats.roundTripMs)).toBe(true);
    });
});
