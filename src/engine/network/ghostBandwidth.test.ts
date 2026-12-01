import {describe, expect, test} from "../testing/harness";
import {NULL_ENTITY} from "../core";
import type {Entity, World} from "../core";
import {LocalPosition} from "../translation/localPosition";
import {LocalToWorld} from "../translation/localToWorld";
import {LocalToWorldSystem} from "../translation/localToWorldSystem";
import {ghostPositionsIn, networkIdsIn, ReplicationRig, spawnPrefab} from "../testing/replicationRig";
import {consoleMessagesDuring} from "../testing/consoleCapture";
import {DRONE_PREFAB_PATH, PILOT_PREFAB_PATH, ROCK_PREFAB_PATH} from "../testing/replicationPrefabs";
import type {ClientSession} from "../testing/networkSessions";
import {joinedProbe, probeLayout, runProbes, runSnapshots, serverGhostsOf, SnapshotProbe} from "../testing/snapshotProbe";
import {ghostMoverOf} from "../testing/ghostMover";
import {DEFAULT_GHOST_IMPORTANCE, Ghost} from "./ghost";
import {GhostOwner} from "./ghostOwner";
import {distanceWeightOf, isGhostRelevant, MIN_DISTANCE_WEIGHT, relevancyExitRadiusOf, ViewpointPosition} from "./ghostRelevancy";
import {NetworkClientState} from "./networkClient";
import {DEFAULT_NETWORK_LINK_SETTINGS} from "./networkLink";
import {NetworkSettings} from "./networkSettings";
import {NetworkStats} from "./networkStats";
import {NetworkViewpoint} from "./networkViewpoint";
import {ServerGhost} from "./serverGhost";

const RADIUS_UNITS = 10;
const INSIDE_X = 5;
const IN_MARGIN_X = 10.5;
const JUST_INSIDE_X = 9.5;
const BEYOND_EXIT_X = 11.5;
const FAR_X = 1000;
const ORIGIN_X = 0;
const OTHER_VIEWPOINT_X = 100;
const SETTLE_SNAPSHOTS = 3;
const OSCILLATIONS = 10;
const FIRST_ID = 1;
const SECOND_ID = 2;
const THIRD_ID = 3;
const FOURTH_ID = 4;
const VIEWPOINT_POSITION: readonly [number, number, number] = [3, -4, 5];
const ONE_BYTE_BUDGET = 1;
const PRIORITY_RADIUS_UNITS = 100;
const NEAR_X = 10;
const MIDDLE_X = 50;
const DISTANT_X = 80;
const LOW_IMPORTANCE = 1;
const HIGH_IMPORTANCE = 4;
const MIDDLE_IMPORTANCE = 2;
const TOP_IMPORTANCE = 3;
const STARVATION_SNAPSHOTS = 40;
const STEP_X_UNITS = 0.25;
const PACKED_BUDGET_BYTES = 40;
const PACKED_ROCKS = 12;
const PACKED_SNAPSHOTS = 10;
const MESSAGE_KIND_BYTES = 1;
const FRAME_HEADER_BYTES = 1;
const UNSENDABLE_CAP_BYTES = 30;
const JOIN_TICKS = 20;
const LATE_BUDGET_BYTES = 160;
const LATE_DRONES = 30;
const LATE_SPACING_UNITS = 1.5;
const CONVERGE_TICKS = 120;
const CLIENT_SETTLE_TICKS = 40;
const SNAPSHOT_TICKS = 3;
const NOT_PLACED_SNAPSHOT = 7;
const PLACED_SNAPSHOT = 8;
const EXIT_RADIUS_UNITS = 11;
const KNOWN = true;
const UNKNOWN = false;
const REGISTERED_TICK = 0;
const NOT_ALWAYS_RELEVANT = false;
const ALWAYS_RELEVANT = true;
const OWNED_SNAPSHOTS = 10;

function bandwidthRig(configure: (settings: NetworkSettings) => void, linkSettings = DEFAULT_NETWORK_LINK_SETTINGS): ReplicationRig {
    const rig = new ReplicationRig(undefined, linkSettings);
    configure(rig.server.world.resources.getOrCreate(NetworkSettings));
    rig.server.world.getOrCreateSystem(LocalToWorldSystem);
    return rig;
}

function relevancyRig(radiusUnits: number = RADIUS_UNITS): ReplicationRig {
    return bandwidthRig(settings => settings.relevancyRadiusUnits = radiusUnits);
}

function budgetRig(budgetBytes: number): ReplicationRig {
    return bandwidthRig(settings => settings.snapshotBudgetBytes = budgetBytes);
}

function connectionEntityOf(rig: ReplicationRig, connectionId: number): Entity {
    return rig.server.server.connections.find(connection => connection.id === connectionId)!.entity;
}

function viewpointEntityAt(world: World, x: number): Entity {
    return world.entityManager.createEntity("Viewpoint", [new LocalPosition(x, 0, 0), new LocalToWorld()]);
}

function watchFrom(rig: ReplicationRig, connectionId: number, viewpoint: Entity): void {
    const entities = rig.server.world.entityManager, connection = connectionEntityOf(rig, connectionId);
    const existing = entities.getComponent<NetworkViewpoint>(connection, NetworkViewpoint);
    if (existing === undefined) entities.addComponent(connection, new NetworkViewpoint(viewpoint));
    else existing.entity = viewpoint;
}

function watchFromX(rig: ReplicationRig, connectionId: number, x: number): Entity {
    const viewpoint = viewpointEntityAt(rig.server.world, x);
    watchFrom(rig, connectionId, viewpoint);
    return viewpoint;
}

function spawnAt(rig: ReplicationRig, path: string, x: number, configure?: (ghost: Ghost) => void): Entity {
    const spawned = spawnPrefab(rig.server.world, path);
    spawned.rootComponent(LocalPosition).x = x;
    configure?.(spawned.rootComponent(Ghost));
    return spawned.root;
}

function rockAt(rig: ReplicationRig, x: number, configure?: (ghost: Ghost) => void): Entity {
    return spawnAt(rig, ROCK_PREFAB_PATH, x, configure);
}

function moveTo(rig: ReplicationRig, entity: Entity, x: number): void {
    rig.server.world.entityManager.getComponent<LocalPosition>(entity, LocalPosition)!.x = x;
}

function ownedPilotAt(rig: ReplicationRig, x: number, ownerId: number): Entity {
    const spawned = spawnPrefab(rig.server.world, PILOT_PREFAB_PATH);
    spawned.rootComponent(LocalPosition).x = x;
    spawned.rootComponent(GhostOwner).connectionId = ownerId;
    spawned.rootComponent(Ghost).importance = LOW_IMPORTANCE;
    return spawned.root;
}

function knownOnServer(rig: ReplicationRig, probe: SnapshotProbe): number[] {
    return [...serverGhostsOf(rig).knownGhostIdsOf(probe.connectionId)!].sort((a, b) => a - b);
}

function serverPlacedGhost(x: number, snapshot: number, alwaysRelevant = NOT_ALWAYS_RELEVANT): ServerGhost {
    const ghost = new ServerGhost(FIRST_ID, NULL_ENTITY, ROCK_PREFAB_PATH, REGISTERED_TICK, probeLayout());
    ghost.gatherRelevance(DEFAULT_GHOST_IMPORTANCE, alwaysRelevant);
    ghost.placeAt(x, 0, 0, snapshot);
    return ghost;
}

function resolvedViewpointAt(x: number): ViewpointPosition {
    const rig = new ReplicationRig();
    rig.server.world.getOrCreateSystem(LocalToWorldSystem);
    const entity = viewpointEntityAt(rig.server.world, x);
    rig.tick();
    const viewpoint = new ViewpointPosition();
    viewpoint.resolve(rig.server.world, entity);
    return viewpoint;
}

function sentCandidateCount(probe: SnapshotProbe, index: number): number {
    const snapshot = probe.snapshots[index];
    const spawnedIds = new Set(snapshot.spawned.map(([id]) => id));
    return snapshot.spawned.length + snapshot.deltas.length + snapshot.fullStates.filter(state => !spawnedIds.has(state.id)).length;
}

function clientConnectionId(session: ClientSession): number {
    return session.client.connectionId;
}

describe("NetworkViewpoint resolution", () => {
    test("a viewpoint resolves to its entity's world translation, and not for a null entity, a destroyed one or one without LocalToWorld", () => {
        const rig = new ReplicationRig();
        const world = rig.server.world;
        world.getOrCreateSystem(LocalToWorldSystem);
        const entities = world.entityManager;
        const placed = entities.createEntity("Placed", [new LocalPosition(...VIEWPOINT_POSITION), new LocalToWorld()]);
        const untransformed = entities.createEntity("Untransformed", [new LocalPosition(...VIEWPOINT_POSITION)]);
        const destroyed = entities.createEntity("Destroyed", [new LocalPosition(...VIEWPOINT_POSITION), new LocalToWorld()]);
        entities.destroyEntity(destroyed);
        rig.tick();
        const viewpoint = new ViewpointPosition();
        expect(viewpoint.resolve(world, placed)).toBe(true);
        expect([viewpoint.isResolved, viewpoint.x, viewpoint.y, viewpoint.z]).toEqual([true, ...VIEWPOINT_POSITION]);
        expect(viewpoint.resolve(world, NULL_ENTITY)).toBe(false);
        expect(viewpoint.isResolved).toBe(false);
        expect(viewpoint.resolve(world, destroyed)).toBe(false);
        expect(viewpoint.resolve(world, untransformed)).toBe(false);
        expect(viewpoint.isResolved).toBe(false);
    });

    test("a connection without NetworkViewpoint, or whose viewpoint is null, destroyed or untransformed, has no viewpoint and sees every ghost", () => {
        const rig = relevancyRig();
        const probe = joinedProbe(rig);
        rockAt(rig, FAR_X);
        runSnapshots(rig, [probe], SETTLE_SNAPSHOTS);
        expect(serverGhostsOf(rig).viewpointOf(probe.connectionId)!.isResolved).toBe(false);
        expect(probe.knownGhostIds()).toEqual([FIRST_ID]);
        watchFrom(rig, probe.connectionId, NULL_ENTITY);
        runSnapshots(rig, [probe], SETTLE_SNAPSHOTS);
        expect(probe.knownGhostIds()).toEqual([FIRST_ID]);
        const viewpoint = watchFromX(rig, probe.connectionId, ORIGIN_X);
        runSnapshots(rig, [probe], SETTLE_SNAPSHOTS);
        expect(serverGhostsOf(rig).viewpointOf(probe.connectionId)!.isResolved).toBe(true);
        expect(probe.knownGhostIds()).toEqual([]);
        rig.server.world.entityManager.removeComponent(viewpoint, LocalToWorld);
        rockAt(rig, FAR_X);
        runSnapshots(rig, [probe], SETTLE_SNAPSHOTS);
        expect(serverGhostsOf(rig).viewpointOf(probe.connectionId)!.isResolved).toBe(false);
        expect(probe.knownGhostIds()).toEqual([FIRST_ID, SECOND_ID]);
        rig.server.world.entityManager.destroyEntity(viewpoint);
        runSnapshots(rig, [probe], SETTLE_SNAPSHOTS);
        expect(probe.knownGhostIds()).toEqual([FIRST_ID, SECOND_ID]);
        expect(probe.despawns()).toEqual([FIRST_ID]);
    });
});

describe("ghost relevancy", () => {
    test("an unknown ghost is relevant within the radius, a known one until the radius plus the exit margin", () => {
        const viewpoint = resolvedViewpointAt(ORIGIN_X);
        expect(relevancyExitRadiusOf(RADIUS_UNITS)).toBeCloseTo(EXIT_RADIUS_UNITS);
        expect(isGhostRelevant(serverPlacedGhost(JUST_INSIDE_X, PLACED_SNAPSHOT), viewpoint, RADIUS_UNITS, UNKNOWN, PLACED_SNAPSHOT)).toBe(true);
        expect(isGhostRelevant(serverPlacedGhost(IN_MARGIN_X, PLACED_SNAPSHOT), viewpoint, RADIUS_UNITS, UNKNOWN, PLACED_SNAPSHOT)).toBe(false);
        expect(isGhostRelevant(serverPlacedGhost(IN_MARGIN_X, PLACED_SNAPSHOT), viewpoint, RADIUS_UNITS, KNOWN, PLACED_SNAPSHOT)).toBe(true);
        expect(isGhostRelevant(serverPlacedGhost(BEYOND_EXIT_X, PLACED_SNAPSHOT), viewpoint, RADIUS_UNITS, KNOWN, PLACED_SNAPSHOT)).toBe(false);
        expect(isGhostRelevant(serverPlacedGhost(FAR_X, PLACED_SNAPSHOT, ALWAYS_RELEVANT), viewpoint, RADIUS_UNITS, UNKNOWN, PLACED_SNAPSHOT)).toBe(true);
        expect(isGhostRelevant(serverPlacedGhost(FAR_X, NOT_PLACED_SNAPSHOT), viewpoint, RADIUS_UNITS, UNKNOWN, PLACED_SNAPSHOT)).toBe(true);
        expect(isGhostRelevant(serverPlacedGhost(FAR_X, PLACED_SNAPSHOT), viewpoint, 0, UNKNOWN, PLACED_SNAPSHOT)).toBe(true);
        expect(isGhostRelevant(serverPlacedGhost(FAR_X, PLACED_SNAPSHOT), new ViewpointPosition(), RADIUS_UNITS, UNKNOWN, PLACED_SNAPSHOT)).toBe(true);
    });

    test("the distance weight falls from 1 at the viewpoint to a floor at the radius, and is 1 without a radius, viewpoint or position", () => {
        const viewpoint = resolvedViewpointAt(ORIGIN_X);
        expect(distanceWeightOf(serverPlacedGhost(ORIGIN_X, PLACED_SNAPSHOT), viewpoint, RADIUS_UNITS, PLACED_SNAPSHOT)).toBe(1);
        expect(distanceWeightOf(serverPlacedGhost(INSIDE_X, PLACED_SNAPSHOT), viewpoint, RADIUS_UNITS, PLACED_SNAPSHOT)).toBe(1 - INSIDE_X / RADIUS_UNITS);
        expect(distanceWeightOf(serverPlacedGhost(FAR_X, PLACED_SNAPSHOT), viewpoint, RADIUS_UNITS, PLACED_SNAPSHOT)).toBe(MIN_DISTANCE_WEIGHT);
        expect(distanceWeightOf(serverPlacedGhost(FAR_X, PLACED_SNAPSHOT), viewpoint, 0, PLACED_SNAPSHOT)).toBe(1);
        expect(distanceWeightOf(serverPlacedGhost(FAR_X, PLACED_SNAPSHOT), new ViewpointPosition(), RADIUS_UNITS, PLACED_SNAPSHOT)).toBe(1);
        expect(distanceWeightOf(serverPlacedGhost(FAR_X, NOT_PLACED_SNAPSHOT), viewpoint, RADIUS_UNITS, PLACED_SNAPSHOT)).toBe(1);
    });

    test("a ghost spawns when it comes within the radius, stays through the exit margin, despawns beyond it, and spawns again with a full state", () => {
        const rig = relevancyRig();
        const probe = joinedProbe(rig);
        watchFromX(rig, probe.connectionId, ORIGIN_X);
        const rock = rockAt(rig, INSIDE_X);
        runSnapshots(rig, [probe], SETTLE_SNAPSHOTS);
        expect(probe.knownGhostIds()).toEqual([FIRST_ID]);
        moveTo(rig, rock, IN_MARGIN_X);
        runSnapshots(rig, [probe], SETTLE_SNAPSHOTS);
        expect(probe.knownGhostIds()).toEqual([FIRST_ID]);
        expect(probe.despawns()).toEqual([]);
        moveTo(rig, rock, BEYOND_EXIT_X);
        runSnapshots(rig, [probe], SETTLE_SNAPSHOTS);
        expect(probe.despawns()).toEqual([FIRST_ID]);
        expect(probe.knownGhostIds()).toEqual([]);
        expect(knownOnServer(rig, probe)).toEqual([]);
        moveTo(rig, rock, IN_MARGIN_X);
        runSnapshots(rig, [probe], SETTLE_SNAPSHOTS);
        expect(probe.spawnedIds()).toEqual([FIRST_ID]);
        moveTo(rig, rock, INSIDE_X);
        runSnapshots(rig, [probe], SETTLE_SNAPSHOTS);
        expect(probe.spawnedIds()).toEqual([FIRST_ID, FIRST_ID]);
        expect(probe.valuesOf(FIRST_ID).LocalPosition).toEqual([INSIDE_X, 0, 0]);
        expect(knownOnServer(rig, probe)).toEqual([FIRST_ID]);
    });

    test("a ghost oscillating across the radius does not respawn every snapshot", () => {
        const rig = relevancyRig();
        const probe = joinedProbe(rig);
        watchFromX(rig, probe.connectionId, ORIGIN_X);
        const rock = rockAt(rig, JUST_INSIDE_X);
        runSnapshots(rig, [probe], SETTLE_SNAPSHOTS);
        for (let i = 0; i < OSCILLATIONS; i++) {
            moveTo(rig, rock, i % 2 === 0 ? IN_MARGIN_X : JUST_INSIDE_X);
            runSnapshots(rig, [probe], 1);
        }
        expect(probe.spawnedIds()).toEqual([FIRST_ID]);
        expect(probe.despawns()).toEqual([]);
    });

    test("alwaysRelevant ghosts are sent at any distance, and radius 0 sends every ghost whatever the viewpoint", () => {
        const rig = relevancyRig();
        const probe = joinedProbe(rig);
        watchFromX(rig, probe.connectionId, ORIGIN_X);
        rockAt(rig, FAR_X);
        rockAt(rig, FAR_X, ghost => ghost.alwaysRelevant = true);
        runSnapshots(rig, [probe], SETTLE_SNAPSHOTS);
        expect(probe.knownGhostIds()).toEqual([SECOND_ID]);
        rig.server.world.resources.get(NetworkSettings).relevancyRadiusUnits = 0;
        runSnapshots(rig, [probe], SETTLE_SNAPSHOTS);
        expect(probe.knownGhostIds()).toEqual([FIRST_ID, SECOND_ID]);
    });

    test("two connections with different viewpoints see different ghosts", () => {
        const rig = relevancyRig();
        const near = joinedProbe(rig);
        const far = joinedProbe(rig);
        watchFromX(rig, near.connectionId, ORIGIN_X);
        watchFromX(rig, far.connectionId, OTHER_VIEWPOINT_X);
        rockAt(rig, ORIGIN_X);
        rockAt(rig, OTHER_VIEWPOINT_X);
        runSnapshots(rig, [near, far], SETTLE_SNAPSHOTS);
        expect(near.knownGhostIds()).toEqual([FIRST_ID]);
        expect(far.knownGhostIds()).toEqual([SECOND_ID]);
    });

    test("a client spawns and despawns ghosts as they enter and leave relevancy, also when one comes back before its despawn is shown", () => {
        const rig = relevancyRig();
        const client = rig.addClient();
        rig.run(JOIN_TICKS);
        expect(client.client.state).toBe(NetworkClientState.Connected);
        watchFromX(rig, clientConnectionId(client), ORIGIN_X);
        const rock = rockAt(rig, FAR_X);
        rig.run(CLIENT_SETTLE_TICKS);
        expect(networkIdsIn(client.world)).toEqual([]);
        moveTo(rig, rock, INSIDE_X);
        rig.run(CLIENT_SETTLE_TICKS);
        expect(networkIdsIn(client.world)).toEqual([FIRST_ID]);
        moveTo(rig, rock, FAR_X);
        rig.run(CLIENT_SETTLE_TICKS);
        expect(networkIdsIn(client.world)).toEqual([]);
        moveTo(rig, rock, INSIDE_X);
        rig.run(CLIENT_SETTLE_TICKS);
        moveTo(rig, rock, FAR_X);
        rig.run(SNAPSHOT_TICKS);
        moveTo(rig, rock, ORIGIN_X);
        rig.run(CLIENT_SETTLE_TICKS);
        expect(client.client.state).toBe(NetworkClientState.Connected);
        expect(ghostPositionsIn(client.world).map(ghost => [ghost.id, ghost.x])).toEqual([[FIRST_ID, ORIGIN_X]]);
    });
});

describe("ghost priority and the snapshot budget", () => {
    test("under a budget the most important ghost goes first, and deferred ones keep their place", () => {
        const rig = budgetRig(ONE_BYTE_BUDGET);
        const probe = joinedProbe(rig);
        rockAt(rig, ORIGIN_X, ghost => ghost.importance = LOW_IMPORTANCE);
        rockAt(rig, ORIGIN_X, ghost => ghost.importance = TOP_IMPORTANCE);
        rockAt(rig, ORIGIN_X, ghost => ghost.importance = MIDDLE_IMPORTANCE);
        runSnapshots(rig, [probe], SETTLE_SNAPSHOTS + 2);
        expect(probe.spawnedIds()).toEqual([SECOND_ID, THIRD_ID, FIRST_ID]);
        expect(probe.snapshots.every(snapshot => snapshot.spawned.length <= 1)).toBe(true);
    });

    test("with a radius and a viewpoint nearer ghosts go first", () => {
        const rig = bandwidthRig(settings => {
            settings.snapshotBudgetBytes = ONE_BYTE_BUDGET;
            settings.relevancyRadiusUnits = PRIORITY_RADIUS_UNITS;
        });
        const probe = joinedProbe(rig);
        watchFromX(rig, probe.connectionId, ORIGIN_X);
        rockAt(rig, DISTANT_X);
        rockAt(rig, NEAR_X);
        rockAt(rig, MIDDLE_X);
        runSnapshots(rig, [probe], SETTLE_SNAPSHOTS + 2);
        expect(probe.spawnedIds()).toEqual([SECOND_ID, THIRD_ID, FIRST_ID]);
    });

    test("every snapshot carries at least one candidate, even one above the budget", () => {
        const rig = budgetRig(ONE_BYTE_BUDGET);
        const probe = joinedProbe(rig);
        for (let i = 0; i < SETTLE_SNAPSHOTS; i++) rockAt(rig, ORIGIN_X);
        const first = probe.snapshots.length;
        runSnapshots(rig, [probe], SETTLE_SNAPSHOTS + 2);
        const carried = probe.snapshots.slice(first).map((_, i) => sentCandidateCount(probe, first + i));
        expect(carried.filter(count => count > 0)).toEqual([1, 1, 1]);
        expect(probe.knownGhostIds()).toEqual([FIRST_ID, SECOND_ID, THIRD_ID]);
    });

    test("no starvation: a less important ghost that keeps changing is still sent while more important ones fill every snapshot", () => {
        const rig = budgetRig(ONE_BYTE_BUDGET);
        const probe = joinedProbe(rig);
        rockAt(rig, ORIGIN_X, ghost => ghost.importance = LOW_IMPORTANCE);
        for (let i = 0; i < SETTLE_SNAPSHOTS; i++) rockAt(rig, ORIGIN_X, ghost => ghost.importance = HIGH_IMPORTANCE);
        runSnapshots(rig, [probe], SETTLE_SNAPSHOTS + FOURTH_ID);
        expect(probe.knownGhostIds()).toEqual([FIRST_ID, SECOND_ID, THIRD_ID, FOURTH_ID]);
        const mover = ghostMoverOf(rig);
        mover.stepXUnits = STEP_X_UNITS;
        mover.writesLeft = Number.POSITIVE_INFINITY;
        const first = probe.snapshots.length;
        runSnapshots(rig, [probe], STARVATION_SNAPSHOTS);
        const sentIds = new Set(probe.snapshots.slice(first).flatMap(snapshot => snapshot.deltas.map(delta => delta.id)));
        expect([...sentIds].sort((a, b) => a - b)).toEqual([FIRST_ID, SECOND_ID, THIRD_ID, FOURTH_ID]);
        expect(rig.server.world.resources.get(NetworkStats).deferredGhostCount > 0).toBe(true);
        expect(serverGhostsOf(rig).priorityOf(probe.connectionId, FIRST_ID) >= 0).toBe(true);
    });

    test("bodies stay within the budget, several ghosts share a snapshot, and every moving ghost is sent", () => {
        const rig = budgetRig(PACKED_BUDGET_BYTES);
        const probe = joinedProbe(rig);
        for (let i = 0; i < PACKED_ROCKS; i++) rockAt(rig, ORIGIN_X);
        runSnapshots(rig, [probe], PACKED_ROCKS + SETTLE_SNAPSHOTS);
        expect(probe.knownGhostIds().length).toBe(PACKED_ROCKS);
        const mover = ghostMoverOf(rig);
        mover.stepXUnits = STEP_X_UNITS;
        mover.writesLeft = Number.POSITIVE_INFINITY;
        const first = probe.snapshots.length;
        runSnapshots(rig, [probe], PACKED_SNAPSHOTS);
        const moving = probe.snapshots.slice(first);
        expect(probe.snapshots.every((snapshot, i) => snapshot.bytes + MESSAGE_KIND_BYTES <= PACKED_BUDGET_BYTES || sentCandidateCount(probe, i) === 1)).toBe(true);
        expect(moving.every(snapshot => snapshot.bytes + MESSAGE_KIND_BYTES <= PACKED_BUDGET_BYTES)).toBe(true);
        expect(Math.max(...moving.map(snapshot => snapshot.deltas.length)) > 1).toBe(true);
        expect(new Set(moving.flatMap(snapshot => snapshot.deltas.map(delta => delta.id))).size).toBe(PACKED_ROCKS);
    });

    test("a ghost that cannot fit the link's cap even alone is logged once and skipped, and the snapshot still goes out", () => {
        const rig = bandwidthRig(() => undefined, {...DEFAULT_NETWORK_LINK_SETTINGS, maxMessageBytes: UNSENDABLE_CAP_BYTES});
        const probe = joinedProbe(rig);
        const sent = probe.snapshots.length;
        spawnAt(rig, DRONE_PREFAB_PATH, ORIGIN_X);
        spawnAt(rig, DRONE_PREFAB_PATH, ORIGIN_X);
        const errors = consoleMessagesDuring("error", () => runSnapshots(rig, [probe], SETTLE_SNAPSHOTS));
        expect(errors.length).toBe(1);
        expect(errors[0].startsWith(`GhostSendSystem: ghost ${FIRST_ID} (${DRONE_PREFAB_PATH}) needs `)).toBe(true);
        expect(errors[0].includes(`${UNSENDABLE_CAP_BYTES - FRAME_HEADER_BYTES}-byte payload cap of network connection ${probe.connectionId}'s link`)).toBe(true);
        expect(probe.snapshots.length > sent).toBe(true);
        expect(probe.spawns()).toEqual([]);
        expect(rig.server.server.connectionCount).toBe(1);
    });

    test("a ghost owned by a connection is sent to it beyond the relevancy radius and ahead of more important ghosts under the budget, every snapshot it changes, while others still filter it", () => {
        const rig = bandwidthRig(settings => {
            settings.snapshotBudgetBytes = ONE_BYTE_BUDGET;
            settings.relevancyRadiusUnits = RADIUS_UNITS;
        });
        const owner = joinedProbe(rig), other = joinedProbe(rig);
        watchFromX(rig, owner.connectionId, ORIGIN_X);
        watchFromX(rig, other.connectionId, ORIGIN_X);
        rockAt(rig, ORIGIN_X, ghost => ghost.importance = HIGH_IMPORTANCE);
        ownedPilotAt(rig, FAR_X, owner.connectionId);
        runSnapshots(rig, [owner, other], SETTLE_SNAPSHOTS + 2);
        expect(owner.spawnedIds()).toEqual([SECOND_ID, FIRST_ID]);
        expect(other.knownGhostIds()).toEqual([FIRST_ID]);
        const mover = ghostMoverOf(rig);
        mover.stepXUnits = STEP_X_UNITS;
        mover.writesLeft = Number.POSITIVE_INFINITY;
        const first = owner.snapshots.length;
        runSnapshots(rig, [owner, other], OWNED_SNAPSHOTS);
        const moving = owner.snapshots.slice(first);
        expect(moving.every(snapshot => snapshot.deltas.map(delta => delta.id).includes(SECOND_ID))).toBe(true);
        expect(owner.despawns()).toEqual([]);
        expect(other.knownGhostIds()).toEqual([FIRST_ID]);
    });

    test("a late joiner in a world larger than the budget receives it over several snapshots and converges to the server's positions", () => {
        const rig = budgetRig(LATE_BUDGET_BYTES);
        for (let i = 0; i < LATE_DRONES; i++) spawnAt(rig, DRONE_PREFAB_PATH, i * LATE_SPACING_UNITS);
        rig.run(JOIN_TICKS);
        const probe = new SnapshotProbe(rig);
        const client = rig.addClient();
        const stats = rig.server.world.resources.getOrCreate(NetworkStats);
        const deferredCounts: number[] = [];
        for (let tick = 0; tick < CONVERGE_TICKS; tick++) {
            runProbes(rig, [probe], 1);
            deferredCounts.push(stats.deferredGhostCount);
        }
        expect(Math.max(...deferredCounts) > 0).toBe(true);
        expect(probe.snapshots.filter(snapshot => snapshot.spawned.length > 0).length > 1).toBe(true);
        expect(probe.snapshots.every(snapshot => snapshot.bytes + MESSAGE_KIND_BYTES <= LATE_BUDGET_BYTES)).toBe(true);
        expect(probe.knownGhostIds().length).toBe(LATE_DRONES);
        expect(stats.deferredGhostCount).toBe(0);
        expect(client.client.state).toBe(NetworkClientState.Connected);
        const serverPositions = ghostPositionsIn(rig.server.world).map(ghost => [ghost.id, ghost.x, ghost.y, ghost.z]);
        expect(ghostPositionsIn(client.world).map(ghost => [ghost.id, ghost.x, ghost.y, ghost.z])).toEqual(serverPositions);
    });
});
