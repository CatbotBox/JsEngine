import {describe, expect, test} from "../testing/harness";
import {NULL_ENTITY} from "../core";
import type {Entity, World} from "../core";
import {Vec3} from "../math/types/vec";
import {LocalPosition} from "../translation/localPosition";
import {LocalToWorld} from "../translation/localToWorld";
import {LocalToWorldSystem} from "../translation/localToWorldSystem";
import {ghostPositionsIn, networkIdsIn, ReplicationRig, spawnPrefab} from "../testing/replicationRig";
import {consoleMessagesDuring} from "../testing/consoleCapture";
import {DRONE_PREFAB_PATH, PILOT_PREFAB_PATH, ROCK_PREFAB_PATH} from "../testing/replicationPrefabs";
import {joinedProbe, runProbes, runSnapshots, serverGhostsOf, SnapshotProbe} from "../testing/snapshotProbe";
import {ghostMoverOf} from "../testing/ghostMover";
import {Beacon} from "../testing/replicationComponents";
import {Ghost} from "./ghost";
import {GhostOwner} from "./ghostOwner";
import {NetworkClientState} from "./networkClient";
import {DEFAULT_NETWORK_LINK_SETTINGS} from "./networkLink";
import {NetworkSettings} from "./networkSettings";
import {NetworkStats} from "./networkStats";
import {NetworkViewpoint} from "./networkViewpoint";

const RADIUS_UNITS = 10;
const INSIDE_X = 5;
const IN_MARGIN_X = 10.5;
const BEYOND_EXIT_X = 11.5;
const FAR_X = 1000;
const ORIGIN_X = 0;
const OTHER_VIEWPOINT_X = 100;
const SETTLE_SNAPSHOTS = 3;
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
const RAISED_LEVEL = 9;
const PLACES_OUTSIDE_X: readonly number[] = [30, 50, 80];
const CAP_BELOW_AN_EMPTY_SNAPSHOT_BYTES = 10;
const UNSENDABLE_CAP_BYTES = 30;
const JOIN_TICKS = 20;
const LATE_BUDGET_BYTES = 160;
const LATE_DRONES = 30;
const LATE_SPACING_UNITS = 1.5;
const CONVERGE_TICKS = 120;
const CLIENT_SETTLE_TICKS = 40;
const SNAPSHOT_TICKS = 3;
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

function sentCandidateCount(probe: SnapshotProbe, index: number): number {
    const snapshot = probe.snapshots[index];
    const spawnedIds = new Set(snapshot.spawned.map(([id]) => id));
    return snapshot.spawned.length + snapshot.deltas.length + snapshot.fullStates.filter(state => !spawnedIds.has(state.id)).length;
}

describe("NetworkViewpoint", () => {
    test("a viewpoint is its entity's world translation on every axis", () => {
        const rig = relevancyRig(), probe = joinedProbe(rig);
        const viewpoint = rig.server.world.entityManager.createEntity("Viewpoint", [new LocalPosition(...VIEWPOINT_POSITION), new LocalToWorld()]);
        watchFrom(rig, probe.connectionId, viewpoint);
        const place = (x: number, y: number, z: number): void => {
            spawnPrefab(rig.server.world, ROCK_PREFAB_PATH).rootComponent(LocalPosition).xyz = Vec3.alloc(x, y, z);
        };
        const [x, y, z] = VIEWPOINT_POSITION;
        place(x, y, z);
        for (const [dx, dy, dz] of [[1, 0, 0], [0, 1, 0], [0, 0, 1]]) place(x + dx * BEYOND_EXIT_X, y + dy * BEYOND_EXIT_X, z + dz * BEYOND_EXIT_X);
        runSnapshots(rig, [probe], SETTLE_SNAPSHOTS);
        expect(probe.knownGhostIds()).toEqual([FIRST_ID]);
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

    test("alwaysRelevant ghosts and ones without a place in the world are sent at any distance, and radius 0 sends every ghost whatever the viewpoint", () => {
        const rig = relevancyRig();
        const probe = joinedProbe(rig);
        watchFromX(rig, probe.connectionId, ORIGIN_X);
        rockAt(rig, FAR_X);
        rockAt(rig, FAR_X, ghost => ghost.alwaysRelevant = true);
        const unplaced = rockAt(rig, FAR_X);
        runSnapshots(rig, [probe], SETTLE_SNAPSHOTS);
        expect(probe.knownGhostIds()).toEqual([SECOND_ID]);
        rig.server.world.entityManager.removeComponent(unplaced, LocalToWorld);
        runSnapshots(rig, [probe], SETTLE_SNAPSHOTS);
        expect(probe.knownGhostIds()).toEqual([SECOND_ID, THIRD_ID]);
        rig.server.world.resources.get(NetworkSettings).relevancyRadiusUnits = 0;
        runSnapshots(rig, [probe], SETTLE_SNAPSHOTS);
        expect(probe.knownGhostIds()).toEqual([FIRST_ID, SECOND_ID, THIRD_ID]);
    });

    test("a ghost that changed while its despawn could not be sent, and then came back, reaches the connection with that change", () => {
        const linkSettings = {...DEFAULT_NETWORK_LINK_SETTINGS};
        const rig = bandwidthRig(settings => settings.relevancyRadiusUnits = RADIUS_UNITS, linkSettings), probe = joinedProbe(rig);
        watchFromX(rig, probe.connectionId, ORIGIN_X);
        const drone = spawnAt(rig, DRONE_PREFAB_PATH, INSIDE_X);
        runSnapshots(rig, [probe], SETTLE_SNAPSHOTS);
        linkSettings.maxMessageBytes = CAP_BELOW_AN_EMPTY_SNAPSHOT_BYTES;
        moveTo(rig, drone, BEYOND_EXIT_X);
        rig.server.world.entityManager.getComponent<Beacon>(drone, Beacon)!.level = RAISED_LEVEL;
        consoleMessagesDuring("error", () => runSnapshots(rig, [probe], 1));
        linkSettings.maxMessageBytes = DEFAULT_NETWORK_LINK_SETTINGS.maxMessageBytes;
        moveTo(rig, drone, IN_MARGIN_X);
        runSnapshots(rig, [probe], 1);
        expect(probe.despawns()).toEqual([]);
        expect(probe.valuesOf(FIRST_ID)).toEqual({Beacon: [RAISED_LEVEL], LocalPosition: [IN_MARGIN_X, 0, 0]});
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
        watchFromX(rig, client.client.connectionId, ORIGIN_X);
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

    test("ghosts that wait for their turn and leave the radius lose their place in the line", () => {
        const rig = bandwidthRig(settings => {
            settings.snapshotBudgetBytes = ONE_BYTE_BUDGET;
            settings.relevancyRadiusUnits = RADIUS_UNITS;
        });
        const probe = joinedProbe(rig);
        watchFromX(rig, probe.connectionId, ORIGIN_X);
        for (let i = 0; i < SETTLE_SNAPSHOTS * 2; i++) rockAt(rig, ORIGIN_X, ghost => ghost.importance = HIGH_IMPORTANCE);
        const waiting = PLACES_OUTSIDE_X.map(() => rockAt(rig, ORIGIN_X, ghost => ghost.importance = LOW_IMPORTANCE));
        const priorities = (): number[] => waiting.map((_, i) => serverGhostsOf(rig).priorityOf(probe.connectionId, SETTLE_SNAPSHOTS * 2 + 1 + i));
        runSnapshots(rig, [probe], SETTLE_SNAPSHOTS);
        expect(priorities().every(priority => priority > 0)).toBe(true);
        waiting.forEach((rock, i) => moveTo(rig, rock, PLACES_OUTSIDE_X[i]));
        runSnapshots(rig, [probe], 1);
        expect(priorities()).toEqual(waiting.map(() => 0));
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
