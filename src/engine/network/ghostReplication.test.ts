import {describe, expect, test} from "../testing/harness";
import {createSystems, EntityCommandBufferSystem, EntityQuery, NetworkRoles, System} from "../core";
import type {Entity, SystemCtor, World} from "../core";
import {MAT4_TRANSLATION_X, MAT4_TRANSLATION_Y, MAT4_TRANSLATION_Z} from "../math/mat4Layout";
import {asFloat32Array} from "../math/types/vec";
import {LocalPosition} from "../translation/localPosition";
import {LocalToWorld} from "../translation/localToWorld";
import {TranslationSystemGroup} from "../translation/translationSystemGroup";
import {GhostSendSystem} from "./ghostSendSystem";
import type {MemoryNetworkConditions} from "../testing/memoryNetwork";
import type {ClientSession} from "../testing/networkSessions";
import {ghostPositionsIn, networkIdsIn, ReplicationRig, RIG_TICK_MS, spawnPrefab} from "../testing/replicationRig";
import {Beacon, PREFAB_BEACON_LEVEL} from "../testing/replicationComponents";
import {DRONE_PREFAB_PATH, PREFAB_BEACON_GLOW, ROCK_PREFAB_PATH} from "../testing/replicationPrefabs";
import {NO_DESPAWN_TICK, NO_SAMPLED_TICK} from "./clientGhost";
import {ClientGhosts} from "./clientGhosts";
import {fnv1a32} from "./fnv1a32";
import {NetworkClientState} from "./networkClient";
import {NetworkId} from "./networkId";
import {DEFAULT_INTERPOLATION_DELAY_SNAPSHOTS, DEFAULT_POSITION_QUANTIZE_STEP} from "./networkSettings";

interface Position {
    readonly x: number;
    readonly y: number;
    readonly z: number;
}

interface ClientGhostView extends Position {
    readonly worldX: number;
    readonly worldY: number;
    readonly worldZ: number;
    readonly level: number | undefined;
    readonly glow: number | undefined;
    readonly enabled: boolean;
    readonly spawnTick: number;
    readonly despawnTick: number;
    readonly sampledTick: number;
}

interface ClientFrame {
    readonly serverTick: number;
    readonly clockTick: number;
    readonly clockRunning: boolean;
    readonly newestServerTick: number;
    readonly ghosts: ReadonlyMap<number, ClientGhostView>;
}

const ONE_WAY_LATENCY_MS = 50;
const JITTER_MS = 25;
const LATENT_CONDITIONS: MemoryNetworkConditions = {oneWayLatencyMs: ONE_WAY_LATENCY_MS, jitterMs: JITTER_MS, lossFraction: 0, retransmitDelayMs: 0};
const STALL_MS = 300;
const EVERY_MESSAGE = 1;
const STALLING_CONDITIONS: MemoryNetworkConditions = {...LATENT_CONDITIONS, lossFraction: EVERY_MESSAGE, retransmitDelayMs: STALL_MS};
const STALL_TICK = 50;
const MIN_STALL_FRAMES = 12;
const SPAWN_TICK = 30;
const LEVEL_TICK = 45;
const ROCK_TICK = 50;
const DESTROY_TICK = 60;
const STOP_TICK = 90;
const END_TICK = 150;
const LATE_JOIN_TICK = 100;
const LATE_END_TICK = 140;
const DISCONNECT_TICKS = 3;
const DRONE_COUNT = 3;
const DRONE_SPACING_UNITS = 10;
const STEP_X_UNITS = 0.5;
const STEP_Y_UNITS = -0.25;
const RAISED_LEVEL = 7;
const RAISED_GLOW = 9;
const TICKS_PER_SNAPSHOT = 3;
const DRONE_SPAWN_SNAPSHOT_TICK = 33;
const LEVEL_SAMPLE_TICK = 45;
const DESPAWN_SNAPSHOT_TICK = 63;
const LAST_LINEAR_SAMPLE_TICK = STOP_TICK - TICKS_PER_SNAPSHOT;
const INTERPOLATION_DELAY_TICKS = DEFAULT_INTERPOLATION_DELAY_SNAPSHOTS * TICKS_PER_SNAPSHOT;
const STEADY_OFFSET_TICKS = TICKS_PER_SNAPSHOT;
const LATENCY_TICKS = Math.ceil((ONE_WAY_LATENCY_MS + JITTER_MS) / RIG_TICK_MS);
const CONVERGENCE_MARGIN_TICKS = 6;
const CONVERGED_TICK = STOP_TICK + INTERPOLATION_DELAY_TICKS + LATENCY_TICKS + CONVERGENCE_MARGIN_TICKS;
const BLEND_TOLERANCE_UNITS = 1e-3;
const MIN_BLEND_CHECKS = 50;
const MIN_LOCAL_TO_WORLD_CHECKS = 100;
const LEVELLED_ID = 1;
const DESTROYED_ID = 2;
const KEPT_DRONE_ID = 3;
const ROCK_ID = 4;
const LIVE_IDS = [LEVELLED_ID, KEPT_DRONE_ID, ROCK_ID];
const MOVING_IDS = [LEVELLED_ID, DESTROYED_ID, KEPT_DRONE_ID];
const PLAYER_COUNT = 2;
const DRONE_PREFAB = 0;
const ROCK_PREFAB = 1;
const WORDS_PER_GHOST = 5;
const ENABLED_WORD = 1;
const DISABLED_WORD = 0;
const PINNED_CLIENT_HASHES = [403519263, 963464077];
const NOT_FOUND = -1;
const LOSS_FRACTION = 0.05;
const RETRANSMIT_DELAY_MS = 200;
const LOSSY_CONDITIONS: MemoryNetworkConditions = {...LATENT_CONDITIONS, lossFraction: LOSS_FRACTION, retransmitDelayMs: RETRANSMIT_DELAY_MS};
const LOSSY_POSITION_STEP = 0.2;
const LOSSY_END_TICK = 240;
const LOSSY_SETTLED_TICK = 210;
const RETRANSMIT_HOLD_FRAMES = Math.floor(RETRANSMIT_DELAY_MS / RIG_TICK_MS);

class DroneScript extends System {
    private readonly drones = this.createEntityQuery([Beacon, LocalPosition]);
    private readonly spawned: Entity[] = [];

    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [GhostSendSystem];
    }

    public onUpdate(): void {
        const tick = this.world.time.tickCount;
        if (tick === SPAWN_TICK) this.spawnDrones();
        if (tick === ROCK_TICK) spawnPrefab(this.world, ROCK_PREFAB_PATH);
        if (tick === LEVEL_TICK) {
            const beacon = this.entityManager.getComponent<Beacon>(this.spawned[0], Beacon)!;
            beacon.level = RAISED_LEVEL;
            beacon.glow = RAISED_GLOW;
        }
        if (tick === DESTROY_TICK) this.world.getOrCreateSystem(EntityCommandBufferSystem).getEntityCommandBuffer().destroyEntity(this.spawned[1]);
        if (tick >= STOP_TICK) return;
        this.drones.stream({write: {position: LocalPosition}}).consume(({position}) => {
            position.x += STEP_X_UNITS;
            position.y += STEP_Y_UNITS;
        });
    }

    private spawnDrones(): void {
        for (let i = 0; i < DRONE_COUNT; i++) {
            const drone = spawnPrefab(this.world, DRONE_PREFAB_PATH);
            drone.rootComponent(LocalPosition).x = i * DRONE_SPACING_UNITS;
            this.spawned.push(drone.root);
        }
    }
}

function clientGhostViewsIn(world: World): Map<number, ClientGhostView> {
    const ghosts = world.resources.tryGet(ClientGhosts);
    const views = new Map<number, ClientGhostView>();
    const query = new EntityQuery(world, [NetworkId, LocalPosition, LocalToWorld]);
    query.stream({read: {id: NetworkId, position: LocalPosition, localToWorld: LocalToWorld}, optional: {beacon: Beacon}}, {includeEntity: true, includeDisabled: true})
        .consume(({entity, id, position, localToWorld, beacon}) => {
            const record = ghosts?.ghostWithId(id.id);
            const matrix = asFloat32Array(localToWorld.matrix);
            views.set(id.id, {
                x: position.x, y: position.y, z: position.z,
                worldX: matrix[MAT4_TRANSLATION_X], worldY: matrix[MAT4_TRANSLATION_Y], worldZ: matrix[MAT4_TRANSLATION_Z],
                level: beacon?.level, glow: beacon?.glow,
                enabled: world.entityManager.isEnabled(entity),
                spawnTick: record?.spawnTick ?? Number.NaN,
                despawnTick: record?.despawnTick ?? Number.NaN,
                sampledTick: record?.sampledTick ?? NO_SAMPLED_TICK,
            });
        });
    query.dispose();
    return views;
}

function serverPositionsIn(world: World): Map<number, Position> {
    return new Map(ghostPositionsIn(world).map(({id, x, y, z}) => [id, {x, y, z}]));
}

function isStrictlyBetween(value: number, a: number, b: number): boolean {
    return (a < value && value < b) || (b < value && value < a);
}

function serverBeaconOf(world: World, id: number): Beacon {
    let found: Beacon | undefined;
    const query = new EntityQuery(world, [NetworkId, Beacon]);
    query.stream({read: {networkId: NetworkId, beacon: Beacon}}).consume(({networkId, beacon}) => {
        if (networkId.id === id) found = beacon as Beacon;
    });
    query.dispose();
    return found!;
}

function lastFrameIndexWith(frames: readonly ClientFrame[], id: number): number {
    for (let f = frames.length - 1; f >= 0; f--) {
        if (frames[f].ghosts.has(id)) return f;
    }
    return NOT_FOUND;
}

class ScriptedRun {
    public readonly rig: ReplicationRig;
    public readonly serverFrames = new Map<number, ReadonlyMap<number, Position>>();
    public readonly clientFrames: ClientFrame[][] = [];
    public readonly sessions: ClientSession[] = [];
    private readonly hashWords: number[][] = [];
    private readonly wordScratch = new Float32Array(1);
    private readonly wordBits = new Uint32Array(this.wordScratch.buffer);

    public constructor(clientCount: number, conditions: MemoryNetworkConditions = LATENT_CONDITIONS, positionQuantizeStep: number = DEFAULT_POSITION_QUANTIZE_STEP) {
        this.rig = new ReplicationRig(conditions, undefined, positionQuantizeStep);
        createSystems(this.rig.server.world, [DroneScript], NetworkRoles.Server);
        for (let i = 0; i < clientCount; i++) this.addClient();
    }

    public get serverTick(): number {
        return this.rig.server.world.time.tickCount;
    }

    public addClient(): ClientSession {
        const session = this.rig.addClient();
        this.sessions.push(session);
        this.clientFrames.push([]);
        this.hashWords.push([]);
        return session;
    }

    public advanceTo(serverTick: number): void {
        while (this.serverTick < serverTick) {
            this.rig.tick();
            this.record();
        }
    }

    public frameAt(client: number, serverTick: number): ClientFrame {
        return this.clientFrames[client].find(frame => frame.serverTick === serverTick)!;
    }

    public hashOf(client: number): number {
        return fnv1a32(new Uint8Array(new Uint32Array(this.hashWords[client]).buffer));
    }

    private record(): void {
        const serverTick = this.serverTick;
        this.serverFrames.set(serverTick, serverPositionsIn(this.rig.server.world));
        for (let c = 0; c < this.sessions.length; c++) {
            const world = this.sessions[c].world;
            const ghosts = world.resources.tryGet(ClientGhosts);
            const frame: ClientFrame = {
                serverTick,
                clockTick: ghosts?.clockTick ?? Number.NaN,
                clockRunning: ghosts?.isClockRunning ?? false,
                newestServerTick: ghosts?.newestServerTick ?? Number.NaN,
                ghosts: clientGhostViewsIn(world),
            };
            this.clientFrames[c].push(frame);
            this.hashFrame(this.hashWords[c], frame);
        }
    }

    private hashFrame(words: number[], frame: ClientFrame): void {
        words.push(frame.serverTick, frame.ghosts.size * WORDS_PER_GHOST);
        const ids = [...frame.ghosts.keys()].sort((a, b) => a - b);
        for (const id of ids) {
            const ghost = frame.ghosts.get(id)!;
            words.push(id, this.bitsOf(ghost.x), this.bitsOf(ghost.y), this.bitsOf(ghost.z), ghost.enabled ? ENABLED_WORD : DISABLED_WORD);
        }
    }

    private bitsOf(value: number): number {
        this.wordScratch[0] = value;
        return this.wordBits[0];
    }
}

function scriptedRun(): ScriptedRun {
    const run = new ScriptedRun(PLAYER_COUNT);
    run.advanceTo(END_TICK);
    return run;
}

function stalledRun(): ScriptedRun {
    const run = new ScriptedRun(PLAYER_COUNT);
    run.advanceTo(STALL_TICK - 1);
    run.rig.sessions.network.conditions = STALLING_CONDITIONS;
    run.advanceTo(STALL_TICK + TICKS_PER_SNAPSHOT - 1);
    run.rig.sessions.network.conditions = LATENT_CONDITIONS;
    run.advanceTo(END_TICK);
    return run;
}

function runningFrames(run: ScriptedRun, client: number): ClientFrame[] {
    return run.clientFrames[client].filter(frame => frame.clockRunning);
}

function targetTickOf(frame: ClientFrame): number {
    return frame.newestServerTick - INTERPOLATION_DELAY_TICKS;
}

function isNearTarget(frame: ClientFrame): boolean {
    return Math.abs(targetTickOf(frame) - frame.clockTick) <= STEADY_OFFSET_TICKS;
}

interface FrameWindow {
    readonly first: number;
    readonly last: number;
}

function longestNewestTickHold(frames: readonly ClientFrame[]): FrameWindow {
    let longest: FrameWindow = {first: 0, last: 0};
    let first = 0;
    for (let f = 1; f <= frames.length; f++) {
        if (f < frames.length && frames[f].newestServerTick === frames[first].newestServerTick) continue;
        if (f - 1 - first > longest.last - longest.first) longest = {first, last: f - 1};
        first = f;
    }
    return longest;
}

function expectNeverBackwards(frames: readonly ClientFrame[]): void {
    for (let f = 1; f < frames.length; f++) {
        const previous = frames[f - 1], frame = frames[f];
        expect(frame.clockTick >= previous.clockTick).toBe(true);
        expect(frame.clockTick <= frame.newestServerTick).toBe(true);
        for (const [id, ghost] of frame.ghosts) {
            const before = previous.ghosts.get(id);
            if (before === undefined || !Number.isFinite(before.sampledTick) || !Number.isFinite(ghost.sampledTick)) continue;
            expect(ghost.sampledTick >= before.sampledTick).toBe(true);
        }
    }
}

describe("ghost replication over a 50 ms network with jitter", () => {
    test("clients spawn every ghost with the server's NetworkId, and show one only once their clock reaches its spawn tick", () => {
        const run = scriptedRun();
        const serverIds = networkIdsIn(run.rig.server.world);
        expect(serverIds).toEqual(LIVE_IDS);
        for (let c = 0; c < PLAYER_COUNT; c++) {
            expect(networkIdsIn(run.sessions[c].world)).toEqual(serverIds);
            const ghosts = run.sessions[c].world.resources.get(ClientGhosts);
            expect(ghosts.ghostWithId(LEVELLED_ID)!.spawnTick).toBe(DRONE_SPAWN_SNAPSHOT_TICK);
            expect(ghosts.ghostWithId(ROCK_ID)!.prefabPath).toBe(ROCK_PREFAB_PATH);
            for (const frame of run.clientFrames[c]) {
                for (const ghost of frame.ghosts.values()) expect(ghost.enabled).toBe(frame.clockTick >= ghost.spawnTick);
            }
        }
    });

    test("the replicated integer snaps at the sample the clock reaches, and the unreplicated field keeps its prefab value", () => {
        const run = scriptedRun();
        const serverBeacon = serverBeaconOf(run.rig.server.world, LEVELLED_ID);
        expect(serverBeacon.level).toBe(RAISED_LEVEL);
        expect(serverBeacon.glow).toBe(RAISED_GLOW);
        for (let c = 0; c < PLAYER_COUNT; c++) {
            let raisedFrames = 0;
            for (const frame of run.clientFrames[c]) {
                const ghost = frame.ghosts.get(LEVELLED_ID);
                if (ghost === undefined || !ghost.enabled) continue;
                const raised = frame.clockTick >= LEVEL_SAMPLE_TICK;
                expect(ghost.level).toBe(raised ? RAISED_LEVEL : PREFAB_BEACON_LEVEL);
                expect(ghost.glow).toBe(PREFAB_BEACON_GLOW);
                if (raised) raisedFrames++;
            }
            expect(raisedFrames > 0).toBe(true);
        }
    });

    test("a destroyed ghost disappears on clients only after their clock passes its despawn tick", () => {
        const run = scriptedRun();
        for (let c = 0; c < PLAYER_COUNT; c++) {
            const frames = run.clientFrames[c];
            const lastSeen = lastFrameIndexWith(frames, DESTROYED_ID);
            expect(lastSeen > 0 && lastSeen < frames.length - 1).toBe(true);
            for (let f = 0; f <= lastSeen; f++) {
                const ghost = frames[f].ghosts.get(DESTROYED_ID);
                if (ghost !== undefined && ghost.despawnTick !== NO_DESPAWN_TICK) expect(frames[f].clockTick <= ghost.despawnTick).toBe(true);
            }
            expect(frames[lastSeen].ghosts.get(DESTROYED_ID)!.despawnTick).toBe(DESPAWN_SNAPSHOT_TICK);
            expect(frames[lastSeen].serverTick > DESTROY_TICK).toBe(true);
            expect(frames[lastSeen + 1].clockTick > DESPAWN_SNAPSHOT_TICK).toBe(true);
            expect(run.sessions[c].world.resources.get(ClientGhosts).ghostWithId(DESTROYED_ID)).toBeUndefined();
        }
    });

    test("between samples a ghost's position is a blend, strictly between the neighbouring samples for linear motion", () => {
        const run = scriptedRun();
        for (let c = 0; c < PLAYER_COUNT; c++) {
            let checks = 0;
            for (const frame of run.clientFrames[c]) {
                const clock = frame.clockTick;
                const older = Math.floor(clock / TICKS_PER_SNAPSHOT) * TICKS_PER_SNAPSHOT;
                const newer = older + TICKS_PER_SNAPSHOT;
                const betweenSamples = clock > older && older >= DRONE_SPAWN_SNAPSHOT_TICK && newer <= LAST_LINEAR_SAMPLE_TICK && newer <= frame.newestServerTick;
                if (!betweenSamples) continue;
                const blend = (clock - older) / TICKS_PER_SNAPSHOT;
                for (const id of MOVING_IDS) {
                    const ghost = frame.ghosts.get(id);
                    const from = run.serverFrames.get(older)!.get(id), to = run.serverFrames.get(newer)!.get(id);
                    if (ghost === undefined || !ghost.enabled || from === undefined || to === undefined) continue;
                    expect(isStrictlyBetween(ghost.x, from.x, to.x)).toBe(true);
                    expect(isStrictlyBetween(ghost.y, from.y, to.y)).toBe(true);
                    expect(Math.abs(ghost.x - (from.x + (to.x - from.x) * blend)) < BLEND_TOLERANCE_UNITS).toBe(true);
                    expect(Math.abs(ghost.y - (from.y + (to.y - from.y) * blend)) < BLEND_TOLERANCE_UNITS).toBe(true);
                    checks++;
                }
            }
            expect(checks > MIN_BLEND_CHECKS).toBe(true);
        }
    });

    test("after the server stops moving, each client holds the server's exact positions within the interpolation delay, the latency and a margin", () => {
        const run = scriptedRun();
        const finalPositions = run.serverFrames.get(END_TICK)!;
        expect([...finalPositions.keys()]).toEqual(LIVE_IDS);
        for (let c = 0; c < PLAYER_COUNT; c++) {
            const settled = run.clientFrames[c].filter(frame => frame.serverTick >= CONVERGED_TICK);
            expect(settled.length).toBe(END_TICK - CONVERGED_TICK + 1);
            for (const frame of settled) {
                expect([...frame.ghosts.keys()].sort((a, b) => a - b)).toEqual(LIVE_IDS);
                for (const [id, position] of finalPositions) {
                    const ghost = frame.ghosts.get(id)!;
                    expect([ghost.x, ghost.y, ghost.z]).toEqual([position.x, position.y, position.z]);
                }
            }
        }
    });

    test("LocalToWorld of client ghosts follows their interpolated positions", () => {
        const run = scriptedRun();
        for (let c = 0; c < PLAYER_COUNT; c++) {
            const frames = run.clientFrames[c];
            let checks = 0;
            for (let f = 1; f < frames.length; f++) {
                for (const [id, ghost] of frames[f].ghosts) {
                    if (!ghost.enabled || frames[f - 1].ghosts.get(id)?.enabled !== true) continue;
                    expect([ghost.worldX, ghost.worldY, ghost.worldZ]).toEqual([ghost.x, ghost.y, ghost.z]);
                    checks++;
                }
            }
            expect(checks > MIN_LOCAL_TO_WORLD_CHECKS).toBe(true);
        }
    });

    test("a client that joins late receives every existing ghost and the prefab definitions", () => {
        const run = new ScriptedRun(PLAYER_COUNT);
        run.advanceTo(LATE_JOIN_TICK);
        const late = run.addClient();
        run.advanceTo(LATE_END_TICK);
        expect(late.client.state).toBe(NetworkClientState.Connected);
        expect(networkIdsIn(late.world)).toEqual(LIVE_IDS);
        const ghosts = late.world.resources.get(ClientGhosts);
        expect(ghosts.prefabCount).toBe(2);
        expect(ghosts.prefabPathAt(DRONE_PREFAB)).toBe(DRONE_PREFAB_PATH);
        expect(ghosts.prefabPathAt(ROCK_PREFAB)).toBe(ROCK_PREFAB_PATH);
        const server = run.serverFrames.get(LATE_END_TICK)!;
        const lateFrame = run.frameAt(PLAYER_COUNT, LATE_END_TICK);
        for (const [id, position] of server) {
            const ghost = lateFrame.ghosts.get(id)!;
            expect(ghost.enabled).toBe(true);
            expect([ghost.x, ghost.y, ghost.z]).toEqual([position.x, position.y, position.z]);
        }
        expect(lateFrame.ghosts.get(LEVELLED_ID)!.level).toBe(RAISED_LEVEL);
    });

    test("on disconnect a client's ghosts are destroyed and its ghost state cleared, while the other client keeps its own", () => {
        const run = scriptedRun();
        const [leaving, staying] = run.sessions;
        leaving.client.disconnect();
        run.advanceTo(END_TICK + DISCONNECT_TICKS);
        expect(leaving.client.state).toBe(NetworkClientState.Disconnected);
        expect(networkIdsIn(leaving.world)).toEqual([]);
        const ghosts = leaving.world.resources.get(ClientGhosts);
        expect(ghosts.ghostCount).toBe(0);
        expect(ghosts.prefabCount).toBe(0);
        expect(ghosts.hasServerTick).toBe(false);
        expect(networkIdsIn(staying.world)).toEqual(LIVE_IDS);
    });

    test("the clock stays within one snapshot interval of its target and never steps back", () => {
        const run = scriptedRun();
        for (let c = 0; c < PLAYER_COUNT; c++) {
            const frames = runningFrames(run, c);
            expect(frames.length > MIN_LOCAL_TO_WORLD_CHECKS).toBe(true);
            expect(frames.every(isNearTarget)).toBe(true);
            expectNeverBackwards(frames);
        }
    });

    test("a stall freezes ghosts on the newest sample without moving the clock or any ghost's sampled tick backwards, and the clock catches up afterwards", () => {
        const run = stalledRun();
        for (let c = 0; c < PLAYER_COUNT; c++) {
            const frames = runningFrames(run, c);
            const stall = longestNewestTickHold(frames);
            expect(stall.last - stall.first + 1 >= MIN_STALL_FRAMES).toBe(true);
            expectNeverBackwards(frames);
            const frozen = frames[stall.last];
            expect(frozen.clockTick).toBe(frozen.newestServerTick);
            const newestPositions = run.serverFrames.get(frozen.newestServerTick)!;
            let frozenGhosts = 0;
            for (const id of MOVING_IDS) {
                const ghost = frozen.ghosts.get(id), position = newestPositions.get(id);
                if (ghost === undefined || position === undefined) continue;
                expect(ghost.sampledTick).toBe(frozen.newestServerTick);
                expect([ghost.x, ghost.y, ghost.z]).toEqual([position.x, position.y, position.z]);
                frozenGhosts++;
            }
            expect(frozenGhosts > 0).toBe(true);
            expect(frames[stall.last + 1].newestServerTick > frozen.newestServerTick).toBe(true);
            expect(frames.slice(0, stall.first).every(isNearTarget)).toBe(true);
            expect(frames.slice(stall.last + 1).every(isNearTarget)).toBe(true);
        }
    });

    test("with 5% of messages held back 200 ms and a position step, every client still converges to the server's exact quantized positions", () => {
        const run = new ScriptedRun(PLAYER_COUNT, LOSSY_CONDITIONS, LOSSY_POSITION_STEP);
        run.advanceTo(LOSSY_END_TICK);
        const quantized = (value: number) => Math.fround(Math.round(value / LOSSY_POSITION_STEP) * LOSSY_POSITION_STEP);
        const finalPositions = run.serverFrames.get(LOSSY_END_TICK)!;
        expect([...finalPositions.keys()]).toEqual(LIVE_IDS);
        for (let c = 0; c < PLAYER_COUNT; c++) {
            const frames = runningFrames(run, c);
            expectNeverBackwards(frames);
            const hold = longestNewestTickHold(frames);
            expect(hold.last - hold.first + 1 >= RETRANSMIT_HOLD_FRAMES).toBe(true);
            const settled = run.clientFrames[c].filter(frame => frame.serverTick >= LOSSY_SETTLED_TICK);
            expect(settled.length).toBe(LOSSY_END_TICK - LOSSY_SETTLED_TICK + 1);
            for (const frame of settled) {
                expect([...frame.ghosts.keys()].sort((a, b) => a - b)).toEqual(LIVE_IDS);
                for (const [id, position] of finalPositions) {
                    const ghost = frame.ghosts.get(id)!;
                    expect([ghost.x, ghost.y, ghost.z]).toEqual([quantized(position.x), quantized(position.y), quantized(position.z)]);
                }
            }
        }
    });

    test("the per-tick hash of each client's ghost positions is the same for two fresh runs, and pinned", () => {
        const first = scriptedRun();
        const second = scriptedRun();
        const hashes = [first.hashOf(0), first.hashOf(1)];
        expect([second.hashOf(0), second.hashOf(1)]).toEqual(hashes);
        expect(hashes).toEqual(PINNED_CLIENT_HASHES);
    });
});
