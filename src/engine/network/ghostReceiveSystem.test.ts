import {describe, expect, test} from "../testing/harness";
import {LocalPosition} from "../translation/localPosition";
import {memoryNetworkUrl} from "../testing/memoryNetwork";
import {NetworkSessions} from "../testing/networkSessions";
import type {ClientSession} from "../testing/networkSessions";
import {ghostPositionsIn, networkIdsIn} from "../testing/replicationRig";
import {consoleMessagesDuring} from "../testing/consoleCapture";
import {Beacon, replicationRegistry} from "../testing/replicationComponents";
import {DRONE_PREFAB_PATH, LANTERN_FLAME_INDEX, LANTERN_PREFAB_PATH, LANTERN_UNLIT_INDEX, replicationProjectFiles} from "../testing/replicationPrefabs";
import {SceneManager} from "../scene/sceneManager";
import {ComponentType} from "../core/componentType";
import type {Component, ComponentCtor} from "../core/component";
import {ClientGhosts} from "./clientGhosts";
import {GHOST_SAMPLE_CAPACITY, GhostSamples} from "./ghostSamples";
import type {SampleBracket} from "./ghostSamples";
import {NetworkCloseReason} from "./networkCloseReason";
import {NetworkClientState} from "./networkClient";
import {NetworkLink} from "./networkLink";
import {NetworkMessageCodec} from "./networkMessageCodec";
import {NetworkMessageKind, NO_REPORTED_INPUT_MARGIN_TICKS, NO_REPORTED_INPUT_TICK} from "./networkMessages";
import {DEFAULT_POSITION_QUANTIZE_STEP, NetworkSettings} from "./networkSettings";
import {NetworkStats} from "./networkStats";
import {readReplicatedComponentWire} from "./replicatedFieldCodec";
import {replicationLayoutOf} from "./replicationLayout";
import type {ReplicatedComponentLayout, ReplicationLayout} from "./replicationLayout";
import {SnapshotWriter} from "./snapshotCodec";

interface SpawnedGhost {
    readonly id: number;
    readonly prefabIndex: number;
}

interface GhostState {
    readonly id: number;
    readonly position?: readonly [number, number, number];
    readonly level?: number;
}

interface GhostDelta {
    readonly id: number;
    readonly from: GhostState;
    readonly to: GhostState;
}

interface SnapshotContent {
    readonly prefabs?: readonly string[];
    readonly firstPrefabIndex?: number;
    readonly despawned?: readonly number[];
    readonly spawned?: readonly SpawnedGhost[];
    readonly states?: readonly GhostState[];
    readonly deltas?: readonly GhostDelta[];
}

interface HandDrivenServer {
    readonly url: string;
    readonly links: NetworkLink[];
}

const ANY_FREE_PORT = 0;
const HANDSHAKE_MS = 100;
const DELIVERY_MS = 50;
const FIRST_CONNECTION_ID = 1;
const FIRST_TICK = 30;
const SECOND_TICK = 33;
const THIRD_TICK = 36;
const DRONE_ID = 1;
const OTHER_DRONE_ID = 2;
const UNKNOWN_ID = 9;
const MISSING_PREFAB_PATH = "prefabs/missing.prefab.json";
const DRONE_PREFAB = 0;
const MISSING_PREFAB = 1;
const UNDEFINED_PREFAB = 5;
const DRONE_POSITION: readonly [number, number, number] = [3, 4, 5];
const DRONE_LEVEL = 6;
const TRUNCATED_BYTES = 2;
const NO_LATE_INPUTS = 0;
const NO_SLOTS = 0;
const TICK_A = 10;
const TICK_B = 13;
const TICK_C = 16;
const X_A = 1;
const X_B = 4;
const X_C = 10;
const LEVEL_A = 2;
const LEVEL_C = 8;
const HALFWAY = 0.5;
const BEFORE_FIRST_TICK = 5;
const AFTER_LAST_TICK = 40;
const HALFWAY_TICK = 11.5;
const FIRST_TARGET = 100;
const SNAP_THRESHOLD_TICKS = 6;
const CORRECTION = 0.1;
const AHEAD_TARGET = 104;
const DELAY_TICKS = 6;
const STALLED_UPDATES = 30;
const FAR_BEHIND_TARGET = 80;
const FAR_TARGET = 120;
const POSITION_SLOTS = 3;
const LANTERN_ID = 1;
const LANTERN_PREFAB = 0;
const TICKS_PER_SNAPSHOT = 3;
const MAX_CATCH_UP_SENDS = 20;
const LEVEL_SLOTS = 1;
const MOVED_POSITION: readonly [number, number, number] = [X_B, 0, 0];
const CARRIED = 1;
const TICK_BYTES = 4;
const LITTLE_ENDIAN = true;
const EMPTY_SECTIONS_BEFORE_DELTAS = [0, 0, 0, 0];
const ONE_DELTA = 1;
const DELTA_COUNT_AND_GHOST_ID_BYTES = 2;
const RAW_DELTA_HEADER_BYTES = TICK_BYTES + EMPTY_SECTIONS_BEFORE_DELTAS.length + DELTA_COUNT_AND_GHOST_ID_BYTES;
const BEACON_CHANGED_MASK = 0b01;
const POSITION_CHANGED_MASK = 0b10;
const X_SLOT_MASK = 0b1;
const STRAY_SLOT_BIT = 1;
const STRAY_COMPONENT_BIT = 2;
const QUARTER_STEP = 0.25;
const UNQUANTIZED_POSITION: readonly [number, number, number] = [3.3, -1.1, 0.6];
const QUANTIZED_POSITION: readonly [number, number, number] = [3.25, -1, 0.5];
const UNQUANTIZED_MOVE: readonly [number, number, number] = [3.4, -1.4, 0.6];
const QUANTIZED_MOVE: readonly [number, number, number] = [3.5, -1.5, 0.5];

function handDrivenServer(sessions: NetworkSessions): HandDrivenServer {
    const links: NetworkLink[] = [];
    const listener = sessions.network.serverTransport.listen(ANY_FREE_PORT, connection => {
        const link = new NetworkLink(sessions.network.now);
        link.accept(connection);
        links.push(link);
        return link;
    });
    return {url: memoryNetworkUrl(listener.port), links};
}

function projectLayout(positionQuantizeStep: number = DEFAULT_POSITION_QUANTIZE_STEP): ReplicationLayout {
    return replicationLayoutOf(replicationRegistry(), positionQuantizeStep);
}

function componentOf(layout: ReplicationLayout, ctor: ComponentCtor<Component>): ReplicatedComponentLayout {
    return layout.componentOf(ComponentType.of(ctor))!;
}

function wireOf(layout: ReplicationLayout, state: GhostState): Float64Array {
    const wire = new Float64Array(layout.slotCount);
    if (state.level !== undefined) {
        const beacon = new Beacon();
        beacon.level = state.level;
        readReplicatedComponentWire(componentOf(layout, Beacon), beacon, wire);
    }
    if (state.position !== undefined) readReplicatedComponentWire(componentOf(layout, LocalPosition), new LocalPosition(...state.position), wire);
    return wire;
}

function carriedOf(layout: ReplicationLayout, state: GhostState): Uint8Array {
    const carried = new Uint8Array(layout.components.length);
    if (state.level !== undefined) carried[componentOf(layout, Beacon).index] = CARRIED;
    if (state.position !== undefined) carried[componentOf(layout, LocalPosition).index] = CARRIED;
    return carried;
}

function snapshotBody(serverTick: number, content: SnapshotContent, positionQuantizeStep: number = DEFAULT_POSITION_QUANTIZE_STEP): Uint8Array {
    const layout = projectLayout(positionQuantizeStep);
    const writer = new SnapshotWriter();
    const prefabs = content.prefabs ?? [], despawned = content.despawned ?? [], spawned = content.spawned ?? [], states = content.states ?? [], deltas = content.deltas ?? [];
    const firstPrefabIndex = content.firstPrefabIndex ?? 0;
    writer.begin(serverTick);
    writer.prefabDefinitions(prefabs.length);
    prefabs.forEach((path, i) => writer.prefabDefinition(firstPrefabIndex + i, path));
    writer.despawnedGhosts(despawned.length);
    for (const id of despawned) writer.despawnedGhost(id);
    writer.spawnedGhosts(spawned.length);
    for (const ghost of spawned) writer.spawnedGhost(ghost.id, ghost.prefabIndex);
    writer.fullStates(states.length);
    for (const state of states) {
        writer.fullState(state.id, (state.level === undefined ? 0 : 1) + (state.position === undefined ? 0 : 1));
        if (state.level !== undefined) {
            const beacon = new Beacon();
            beacon.level = state.level;
            writer.componentState(componentOf(layout, Beacon), beacon);
        }
        if (state.position !== undefined) writer.componentState(componentOf(layout, LocalPosition), new LocalPosition(...state.position));
    }
    writer.deltas(deltas.length);
    for (const delta of deltas) writer.ghostDelta(delta.id, layout, carriedOf(layout, delta.to), wireOf(layout, delta.to), wireOf(layout, delta.from));
    return writer.finish().slice();
}

function rawDeltaBody(serverTick: number, ghostId: number, ...deltaBytes: number[]): Uint8Array {
    const header = new Uint8Array(TICK_BYTES);
    new DataView(header.buffer).setUint32(0, serverTick, LITTLE_ENDIAN);
    return new Uint8Array([...header, ...EMPTY_SECTIONS_BEFORE_DELTAS, ONE_DELTA, ghostId, ...deltaBytes]);
}

function outOfOrderFullStateBody(serverTick: number): Uint8Array {
    const layout = projectLayout();
    const writer = new SnapshotWriter();
    writer.begin(serverTick);
    writer.prefabDefinitions(0);
    writer.despawnedGhosts(0);
    writer.spawnedGhosts(0);
    writer.fullStates(1);
    writer.fullState(DRONE_ID, 2);
    writer.componentState(componentOf(layout, LocalPosition), new LocalPosition(...MOVED_POSITION));
    writer.componentState(componentOf(layout, Beacon), new Beacon());
    writer.deltas(0);
    return writer.finish().slice();
}

class ScriptedServer {
    public readonly sessions = new NetworkSessions(replicationProjectFiles());
    public readonly player: ClientSession;
    private readonly server = handDrivenServer(this.sessions);
    private readonly codec = new NetworkMessageCodec();

    public constructor(positionQuantizeStep: number = DEFAULT_POSITION_QUANTIZE_STEP) {
        this.player = this.sessions.clientWorld();
        this.player.world.resources.getOrCreate(NetworkSettings).positionQuantizeStep = positionQuantizeStep;
        new SceneManager(this.player.world, replicationRegistry());
        this.player.client.connect(this.server.url);
        this.sessions.run(HANDSHAKE_MS);
        this.link.send(this.codec.encode({kind: NetworkMessageKind.Welcome, connectionId: FIRST_CONNECTION_ID, scenePath: ""}));
        this.sessions.run(HANDSHAKE_MS);
        expect(this.player.client.state).toBe(NetworkClientState.Connected);
    }

    public get ghosts(): ClientGhosts {
        return this.player.world.resources.get(ClientGhosts);
    }

    private get link(): NetworkLink {
        return this.server.links[0];
    }

    public send(body: Uint8Array): void {
        this.link.send(this.codec.encode({
            kind: NetworkMessageKind.Snapshot,
            reportedInputTick: NO_REPORTED_INPUT_TICK,
            inputMarginTicks: NO_REPORTED_INPUT_MARGIN_TICKS,
            lateInputCount: NO_LATE_INPUTS,
            payload: body,
        }));
        this.sessions.run(DELIVERY_MS);
    }
}

function spawnDrone(server: ScriptedServer): void {
    server.send(snapshotBody(FIRST_TICK, {
        prefabs: [DRONE_PREFAB_PATH],
        spawned: [{id: DRONE_ID, prefabIndex: DRONE_PREFAB}],
        states: [{id: DRONE_ID, level: DRONE_LEVEL, position: DRONE_POSITION}],
    }));
    expect(networkIdsIn(server.player.world)).toEqual([DRONE_ID]);
}

function samplesWith(ticks: readonly number[], xs: readonly number[], levels: readonly (number | undefined)[]): GhostSamples {
    const layout = projectLayout();
    const beacon = componentOf(layout, Beacon), position = componentOf(layout, LocalPosition);
    const offsets = new Int32Array(layout.components.length);
    let slotCount = 0;
    for (const component of layout.components) {
        offsets[component.index] = slotCount;
        slotCount += component.slotCount;
    }
    const values = new Float64Array(slotCount);
    const received = new Float64Array(layout.components.length);
    const samples = new GhostSamples(layout.components.length);
    ticks.forEach((tick, i) => {
        const state = i + 1;
        values[offsets[position.index]] = xs[i];
        received[position.index] = state;
        const level = levels[i];
        if (level !== undefined) {
            values[offsets[beacon.index]] = level;
            received[beacon.index] = state;
        }
        samples.append(tick, layout, values, offsets, received, state);
    });
    return samples;
}

function slotAt(samples: GhostSamples, sample: number, ctor: ComponentCtor<Component>): number {
    const component = componentOf(projectLayout(), ctor);
    return samples.slots[samples.sampleStart(sample) + samples.componentOffset(component.index)];
}

function bracketOf(samples: GhostSamples, clockTick: number): SampleBracket {
    const bracket: SampleBracket = {olderSample: 0, newerSample: 0, blend: 0};
    samples.bracket(clockTick, bracket);
    return bracket;
}

describe("GhostReceiveSystem", () => {
    test("a spawn loads the prefab by path and spawns it disabled with its NetworkId and the first state's values", () => {
        const server = new ScriptedServer();
        spawnDrone(server);
        const [drone] = ghostPositionsIn(server.player.world);
        expect([drone.x, drone.y, drone.z]).toEqual([...DRONE_POSITION]);
        expect(server.player.world.entityManager.getComponent<Beacon>(drone.entity, Beacon)!.level).toBe(DRONE_LEVEL);
        const ghost = server.ghosts.ghostWithId(DRONE_ID)!;
        expect(ghost.spawnTick).toBe(FIRST_TICK);
        expect(ghost.prefabPath).toBe(DRONE_PREFAB_PATH);
        expect(ghost.samples!.count).toBe(1);
        expect(ghost.samples!.slotsPerSample).toBe(POSITION_SLOTS + LEVEL_SLOTS);
    });

    test("every entity of a ghost prefab spawns disabled, and the ones the prefab enables are enabled once the clock reaches the spawn tick", () => {
        const server = new ScriptedServer();
        server.send(snapshotBody(FIRST_TICK, {
            prefabs: [LANTERN_PREFAB_PATH],
            spawned: [{id: LANTERN_ID, prefabIndex: LANTERN_PREFAB}],
            states: [{id: LANTERN_ID, position: DRONE_POSITION}],
        }));
        const ghost = server.ghosts.ghostWithId(LANTERN_ID)!;
        const entities = server.player.world.entityManager;
        expect(ghost.entities.map(entity => entities.isEnabled(entity))).toEqual([false, false, false]);
        expect(ghost.root).toBe(ghost.entities[0]);
        expect(networkIdsIn(server.player.world)).toEqual([LANTERN_ID]);
        let serverTick = FIRST_TICK;
        for (let sends = 0; sends < MAX_CATCH_UP_SENDS && server.ghosts.clockTick < FIRST_TICK; sends++) {
            serverTick += TICKS_PER_SNAPSHOT;
            server.send(snapshotBody(serverTick, {}));
        }
        expect(server.ghosts.clockTick >= FIRST_TICK).toBe(true);
        expect(entities.isEnabled(ghost.root)).toBe(true);
        expect(entities.isEnabled(ghost.entities[LANTERN_UNLIT_INDEX])).toBe(false);
        expect(entities.isEnabled(ghost.entities[LANTERN_FLAME_INDEX])).toBe(true);
    });

    test("a ghost whose prefab cannot be loaded is logged once per path and skipped, and the others still spawn", () => {
        const server = new ScriptedServer();
        const errors = consoleMessagesDuring("error", () => {
            server.send(snapshotBody(FIRST_TICK, {
                prefabs: [DRONE_PREFAB_PATH, MISSING_PREFAB_PATH],
                spawned: [{id: DRONE_ID, prefabIndex: MISSING_PREFAB}, {id: OTHER_DRONE_ID, prefabIndex: MISSING_PREFAB}, {id: UNKNOWN_ID, prefabIndex: DRONE_PREFAB}],
                states: [{id: DRONE_ID, position: DRONE_POSITION}, {id: UNKNOWN_ID, position: DRONE_POSITION}],
            }));
        });
        expect(errors.length).toBe(1);
        expect(errors[0].startsWith(`GhostReceiveSystem: ghosts of the prefab ${MISSING_PREFAB_PATH} are not shown, because it could not be loaded: `)).toBe(true);
        expect(networkIdsIn(server.player.world)).toEqual([UNKNOWN_ID]);
        expect(server.ghosts.ghostWithId(DRONE_ID)!.isSpawned).toBe(false);
        expect(server.ghosts.ghostCount).toBe(3);
        expect(server.player.client.state).toBe(NetworkClientState.Connected);
    });

    const malformed: readonly [string, () => Uint8Array, string][] = [
        ["a despawn of a ghost the client does not have",
            () => snapshotBody(SECOND_TICK, {despawned: [UNKNOWN_ID]}),
            `a Snapshot at server tick ${SECOND_TICK} names ghost ${UNKNOWN_ID}, which this client does not have`],
        ["a state for a ghost the client does not have",
            () => snapshotBody(SECOND_TICK, {states: [{id: UNKNOWN_ID, position: DRONE_POSITION}]}),
            `a Snapshot at server tick ${SECOND_TICK} names ghost ${UNKNOWN_ID}, which this client does not have`],
        ["a second spawn of a ghost the client has",
            () => snapshotBody(SECOND_TICK, {spawned: [{id: DRONE_ID, prefabIndex: DRONE_PREFAB}]}),
            `a Snapshot at server tick ${SECOND_TICK} spawns ghost ${DRONE_ID}, which this client already has`],
        ["a spawn from a prefab index never defined",
            () => snapshotBody(SECOND_TICK, {spawned: [{id: OTHER_DRONE_ID, prefabIndex: UNDEFINED_PREFAB}]}),
            `a Snapshot at server tick ${SECOND_TICK} spawns from prefab index ${UNDEFINED_PREFAB}, which it never defined`],
        ["a prefab definition that skips an index",
            () => snapshotBody(SECOND_TICK, {prefabs: [MISSING_PREFAB_PATH], firstPrefabIndex: UNDEFINED_PREFAB}),
            `a Snapshot at server tick ${SECOND_TICK} defines prefab index ${UNDEFINED_PREFAB}, but the next free index is 1`],
        ["a snapshot that does not move forward in server ticks",
            () => snapshotBody(FIRST_TICK, {}),
            `a Snapshot is for server tick ${FIRST_TICK}, not after the previous snapshot's tick ${FIRST_TICK}`],
        ["a truncated snapshot",
            () => snapshotBody(SECOND_TICK, {}).subarray(0, TRUNCATED_BYTES),
            `a ${TRUNCATED_BYTES}-byte Snapshot is truncated at byte 0`],
        ["a delta for a ghost the client does not have",
            () => snapshotBody(SECOND_TICK, {deltas: [{id: UNKNOWN_ID, from: {id: UNKNOWN_ID, position: DRONE_POSITION}, to: {id: UNKNOWN_ID, position: MOVED_POSITION}}]}),
            `a Snapshot at server tick ${SECOND_TICK} names ghost ${UNKNOWN_ID}, which this client does not have`],
        ["a delta that sets a slot bit past its component's slots",
            () => rawDeltaBody(SECOND_TICK, DRONE_ID, BEACON_CHANGED_MASK, 1 << STRAY_SLOT_BIT),
            `a ${RAW_DELTA_HEADER_BYTES + 2}-byte Snapshot sets slot bit ${STRAY_SLOT_BIT} in a delta for Beacon, which has 1 replicated slots`],
        ["a delta that sets a component bit past the ghost's components",
            () => rawDeltaBody(SECOND_TICK, DRONE_ID, 1 << STRAY_COMPONENT_BIT),
            `a ${RAW_DELTA_HEADER_BYTES + 1}-byte Snapshot sets component bit ${STRAY_COMPONENT_BIT} in the delta for ghost ${DRONE_ID}, which carries 2 replicated components`],
        ["a truncated delta",
            () => rawDeltaBody(SECOND_TICK, DRONE_ID, POSITION_CHANGED_MASK, X_SLOT_MASK, 0, 0),
            `a ${RAW_DELTA_HEADER_BYTES + 4}-byte Snapshot is truncated at byte ${RAW_DELTA_HEADER_BYTES + 2}`],
        ["a full state and a delta for the same ghost in one snapshot",
            () => snapshotBody(SECOND_TICK, {
                states: [{id: DRONE_ID, position: MOVED_POSITION}],
                deltas: [{id: DRONE_ID, from: {id: DRONE_ID, position: DRONE_POSITION}, to: {id: DRONE_ID, position: MOVED_POSITION}}],
            }),
            `a Snapshot at server tick ${SECOND_TICK} carries two states for ghost ${DRONE_ID}`],
        ["a full state that lists its components out of layout order",
            () => outOfOrderFullStateBody(SECOND_TICK),
            `a ${outOfOrderFullStateBody(SECOND_TICK).length}-byte Snapshot lists Beacon out of layout order in the full state of ghost ${DRONE_ID}`],
    ];

    for (const [what, body, detail] of malformed) {
        test(`${what} closes the link with MalformedMessage, and the client's ghosts are destroyed`, () => {
            const server = new ScriptedServer();
            spawnDrone(server);
            server.send(body());
            expect(server.player.client.state).toBe(NetworkClientState.Disconnected);
            expect(server.player.client.closeReason).toBe(NetworkCloseReason.MalformedMessage);
            expect(server.player.client.closeDetail).toBe(detail);
            expect(networkIdsIn(server.player.world)).toEqual([]);
            expect(server.ghosts.ghostCount).toBe(0);
        });
    }

    test("a later state without a component holds that component's previous value, and a new component joins every sample", () => {
        const server = new ScriptedServer();
        spawnDrone(server);
        server.send(snapshotBody(SECOND_TICK, {states: [{id: DRONE_ID, position: [X_B, 0, 0]}]}));
        const samples = server.ghosts.ghostWithId(DRONE_ID)!.samples!;
        expect(samples.count).toBe(2);
        expect(slotAt(samples, samples.sampleAt(0), Beacon)).toBe(DRONE_LEVEL);
        expect(slotAt(samples, samples.sampleAt(0), LocalPosition)).toBe(X_B);
        server.send(snapshotBody(THIRD_TICK, {states: [{id: DRONE_ID, level: LEVEL_C, position: [X_C, 0, 0]}]}));
        expect(slotAt(samples, samples.sampleAt(0), Beacon)).toBe(LEVEL_C);
        expect(server.player.client.state).toBe(NetworkClientState.Connected);
    });

    test("a delta changes only what it names, and a ghost with no state in a snapshot still gets a sample holding its values", () => {
        const server = new ScriptedServer();
        spawnDrone(server);
        server.send(snapshotBody(SECOND_TICK, {deltas: [{
            id: DRONE_ID,
            from: {id: DRONE_ID, level: DRONE_LEVEL, position: DRONE_POSITION},
            to: {id: DRONE_ID, level: DRONE_LEVEL, position: MOVED_POSITION},
        }]}));
        const samples = server.ghosts.ghostWithId(DRONE_ID)!.samples!;
        expect(samples.count).toBe(2);
        expect(slotAt(samples, samples.sampleAt(0), LocalPosition)).toBe(X_B);
        expect(slotAt(samples, samples.sampleAt(0), Beacon)).toBe(DRONE_LEVEL);
        server.send(snapshotBody(THIRD_TICK, {}));
        expect(samples.count).toBe(3);
        expect(samples.ticks[samples.sampleAt(0)]).toBe(THIRD_TICK);
        expect(slotAt(samples, samples.sampleAt(0), LocalPosition)).toBe(X_B);
        expect(slotAt(samples, samples.sampleAt(0), Beacon)).toBe(DRONE_LEVEL);
        expect(server.player.client.state).toBe(NetworkClientState.Connected);
    });

    test("a ghost whose prefab could not load still follows its deltas, so later deltas apply to the right values", () => {
        const server = new ScriptedServer();
        consoleMessagesDuring("error", () => server.send(snapshotBody(FIRST_TICK, {
            prefabs: [MISSING_PREFAB_PATH],
            spawned: [{id: DRONE_ID, prefabIndex: DRONE_PREFAB}],
            states: [{id: DRONE_ID, position: DRONE_POSITION}],
        })));
        server.send(snapshotBody(SECOND_TICK, {deltas: [{id: DRONE_ID, from: {id: DRONE_ID, position: DRONE_POSITION}, to: {id: DRONE_ID, position: MOVED_POSITION}}]}));
        const ghost = server.ghosts.ghostWithId(DRONE_ID)!;
        expect(ghost.isSpawned).toBe(false);
        expect(ghost.samples).toBeUndefined();
        const position = componentOf(projectLayout(), LocalPosition);
        expect(Array.from(ghost.wire.subarray(position.slotOffset, position.slotOffset + position.slotCount))).toEqual([...MOVED_POSITION]);
        expect(server.player.client.state).toBe(NetworkClientState.Connected);
    });

    test("with NetworkSettings.positionQuantizeStep the client holds positions on the step, through full states and deltas", () => {
        const server = new ScriptedServer(QUARTER_STEP);
        server.send(snapshotBody(FIRST_TICK, {
            prefabs: [DRONE_PREFAB_PATH],
            spawned: [{id: DRONE_ID, prefabIndex: DRONE_PREFAB}],
            states: [{id: DRONE_ID, position: UNQUANTIZED_POSITION}],
        }, QUARTER_STEP));
        const [spawned] = ghostPositionsIn(server.player.world);
        expect([spawned.x, spawned.y, spawned.z]).toEqual([...QUANTIZED_POSITION]);
        server.send(snapshotBody(SECOND_TICK, {deltas: [{id: DRONE_ID, from: {id: DRONE_ID, position: UNQUANTIZED_POSITION}, to: {id: DRONE_ID, position: UNQUANTIZED_MOVE}}]}, QUARTER_STEP));
        const samples = server.ghosts.ghostWithId(DRONE_ID)!.samples!;
        const position = componentOf(projectLayout(QUARTER_STEP), LocalPosition);
        const newest = samples.sampleStart(samples.sampleAt(0)) + samples.componentOffset(position.index);
        expect(Array.from(samples.slots.subarray(newest, newest + position.slotCount))).toEqual([...QUANTIZED_MOVE]);
    });

    test("NetworkStats on the client counts ghosts and the latest snapshot body", () => {
        const server = new ScriptedServer();
        spawnDrone(server);
        const body = snapshotBody(SECOND_TICK, {});
        server.send(body);
        const stats = server.player.world.resources.get(NetworkStats);
        expect(stats.ghostCount).toBe(1);
        expect(stats.lastSnapshotBytes).toBe(body.length);
        expect(stats.connectionCount).toBe(1);
        expect(stats.bytesReceivedPerSecond > 0).toBe(true);
    });
});

describe("GhostSamples", () => {
    test("bracket picks the samples around the clock, holds the first before it and the newest after it", () => {
        const samples = samplesWith([TICK_A, TICK_B, TICK_C], [X_A, X_B, X_C], [LEVEL_A, LEVEL_A, LEVEL_C]);
        const halfway = bracketOf(samples, HALFWAY_TICK);
        expect(samples.ticks[halfway.olderSample]).toBe(TICK_A);
        expect(samples.ticks[halfway.newerSample]).toBe(TICK_B);
        expect(halfway.blend).toBe(HALFWAY);
        const before = bracketOf(samples, BEFORE_FIRST_TICK);
        expect([samples.ticks[before.olderSample], samples.ticks[before.newerSample], before.blend]).toEqual([TICK_A, TICK_A, 0]);
        const after = bracketOf(samples, AFTER_LAST_TICK);
        expect([samples.ticks[after.olderSample], samples.ticks[after.newerSample], after.blend]).toEqual([TICK_C, TICK_C, 0]);
        const onSample = bracketOf(samples, TICK_B);
        expect([samples.ticks[onSample.olderSample], onSample.blend]).toEqual([TICK_B, 0]);
    });

    test("a component missing from a state holds its previous value, and one first seen later is filled into every sample", () => {
        const samples = samplesWith([TICK_A, TICK_B, TICK_C], [X_A, X_B, X_C], [undefined, undefined, LEVEL_C]);
        expect(samples.slotsPerSample).toBe(POSITION_SLOTS + LEVEL_SLOTS);
        for (let age = 0; age < samples.count; age++) expect(slotAt(samples, samples.sampleAt(age), Beacon)).toBe(LEVEL_C);
        const held = samplesWith([TICK_A, TICK_B], [X_A, X_B], [LEVEL_A, undefined]);
        expect(slotAt(held, held.sampleAt(0), Beacon)).toBe(LEVEL_A);
        expect(slotAt(held, held.sampleAt(0), LocalPosition)).toBe(X_B);
    });

    test("the ring keeps the newest samples once it is full", () => {
        const count = GHOST_SAMPLE_CAPACITY + 2;
        const ticks = Array.from({length: count}, (_, i) => i);
        const samples = samplesWith(ticks, ticks, ticks.map(() => LEVEL_A));
        expect(samples.count).toBe(GHOST_SAMPLE_CAPACITY);
        expect(samples.ticks[samples.sampleAt(0)]).toBe(count - 1);
        expect(samples.ticks[samples.sampleAt(GHOST_SAMPLE_CAPACITY - 1)]).toBe(count - GHOST_SAMPLE_CAPACITY);
        expect(slotAt(samples, samples.sampleAt(0), LocalPosition)).toBe(count - 1);
        expect(new GhostSamples(projectLayout().components.length).slotsPerSample).toBe(NO_SLOTS);
    });
});

function runningClock(newestTick: number, targetTick: number): ClientGhosts {
    const ghosts = new ClientGhosts();
    expect(ghosts.isClockRunning).toBe(false);
    ghosts.recordNewestServerTick(newestTick);
    ghosts.advanceClock(targetTick, SNAP_THRESHOLD_TICKS, CORRECTION);
    expect(ghosts.isClockRunning).toBe(true);
    return ghosts;
}

describe("ClientGhosts interpolation clock", () => {
    test("starts at the target, advances a tick and corrects a tenth of the error toward a target ahead, and snaps forward when more than the threshold behind", () => {
        const ghosts = runningClock(FIRST_TARGET + DELAY_TICKS, FIRST_TARGET);
        expect(ghosts.clockTick).toBe(FIRST_TARGET);
        ghosts.recordNewestServerTick(FIRST_TARGET + 1 + DELAY_TICKS);
        ghosts.advanceClock(FIRST_TARGET + 1, SNAP_THRESHOLD_TICKS, CORRECTION);
        expect(ghosts.clockTick).toBe(FIRST_TARGET + 1);
        ghosts.recordNewestServerTick(AHEAD_TARGET + DELAY_TICKS);
        ghosts.advanceClock(AHEAD_TARGET, SNAP_THRESHOLD_TICKS, CORRECTION);
        const advanced = FIRST_TARGET + 2;
        expect(ghosts.clockTick).toBeCloseTo(advanced + (AHEAD_TARGET - advanced) * CORRECTION);
        ghosts.recordNewestServerTick(FAR_TARGET + DELAY_TICKS);
        ghosts.advanceClock(FAR_TARGET, SNAP_THRESHOLD_TICKS, CORRECTION);
        expect(ghosts.clockTick).toBe(FAR_TARGET);
    });

    test("a target behind the clock slows it to between 0 and 1 tick per update, so it never steps back, and it never passes the newest server tick", () => {
        const newestTick = FIRST_TARGET + DELAY_TICKS;
        const ghosts = runningClock(newestTick, FIRST_TARGET);
        let previous = ghosts.clockTick;
        for (let update = 0; update < STALLED_UPDATES; update++) {
            ghosts.advanceClock(FIRST_TARGET, SNAP_THRESHOLD_TICKS, CORRECTION);
            const step = ghosts.clockTick - previous;
            expect(step >= 0 && step <= 1).toBe(true);
            expect(ghosts.clockTick <= newestTick).toBe(true);
            previous = ghosts.clockTick;
        }
        expect(ghosts.clockTick).toBe(newestTick);
        ghosts.advanceClock(FAR_BEHIND_TARGET, SNAP_THRESHOLD_TICKS, CORRECTION);
        expect(ghosts.clockTick).toBe(newestTick);
        ghosts.recordNewestServerTick(newestTick + DELAY_TICKS);
        ghosts.advanceClock(newestTick - 1, SNAP_THRESHOLD_TICKS, CORRECTION);
        const advanced = newestTick + 1;
        expect(ghosts.clockTick).toBeCloseTo(advanced + (newestTick - 1 - advanced) * CORRECTION);
    });

    test("a clock that would start past the newest server tick starts on it", () => {
        expect(runningClock(FIRST_TARGET, FAR_TARGET).clockTick).toBe(FIRST_TARGET);
    });
});
