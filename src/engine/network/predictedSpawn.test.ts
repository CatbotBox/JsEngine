import {describe, expect, test} from "../testing/harness";
import {commandBufferOf, createSystems, EntityCommandBufferSystem, EntityQuery, NetworkRoles, World} from "../core";
import type {Entity} from "../core";
import {Input} from "../input/input";
import {resolveInputActions} from "../input/inputActionResolution";
import {Key} from "../input/key";
import {ExternallyMoved, MovedOutsidePhysics} from "../motion/externallyMoved";
import {MotionSystem} from "../motion/motionSystem";
import {DataAssets} from "../scene/dataAssets";
import type {PrefabAsset} from "../scene/prefabAsset";
import {SceneManager} from "../scene/sceneManager";
import {LocalPosition} from "../translation/localPosition";
import {ownedGhostsIn, PILOT_ACTIONS, pilotInputMap} from "../testing/inputCommandRig";
import {pressKey, releaseKey} from "../testing/keyPresses";
import type {MemoryNetworkConditions} from "../testing/memoryNetwork";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {AimWriter} from "../testing/predictionRig";
import {BULLET_SPREAD_UNITS_PER_SECOND, BulletFireSystem, bulletsIn, FIRE_INTERVAL_TICKS, PredictedSpawnRig} from "../testing/predictedSpawnRig";
import type {Bullet, FiringClient} from "../testing/predictedSpawnRig";
import {ReplicationRig, RIG_TICK_MS, spawnPrefab} from "../testing/replicationRig";
import {consoleMessagesDuring} from "../testing/consoleCapture";
import {replicationRegistry} from "../testing/replicationComponents";
import {BULLET_PREFAB_PATH, BULLET_UNITS_PER_SECOND, replicationProjectFiles, ROCK_PREFAB_PATH, SHIP_PREFAB_PATH} from "../testing/replicationPrefabs";
import {joinedProbe, runSnapshots, serverGhostsOf} from "../testing/snapshotProbe";
import {ACTION_HELD, ActionInput, sizeActionInput} from "./actionInput";
import {ClientGhosts, isProvisionalGhostId, PREDICTED_SPAWN_MISS_MARGIN_TICKS} from "./clientGhosts";
import {CATCH_UP_TICKS_ADVANCED, ClientInputCommands} from "./clientInputCommands";
import {FIRST_GHOST_SPAWN_ORDINAL, Ghost, NO_GHOST_SPAWN_ORDINAL, NO_GHOST_SPAWN_TICK} from "./ghost";
import {GhostOwner, NO_GHOST_OWNER} from "./ghostOwner";
import {InterpolatedGhost} from "./interpolatedGhost";
import {NetworkClientState} from "./networkClient";
import {NetworkId} from "./networkId";
import {NetworkStats} from "./networkStats";
import {PredictedGhost} from "./predictedGhost";
import {PredictionTick} from "./predictionTick";
import {spawnGhost} from "./spawnGhost";
import {MS_PER_SECOND} from "../math/units";

const ONE_WAY_LATENCY_MS = 75;
const JITTER_MS = 20;
const LATENT_CONDITIONS: MemoryNetworkConditions = {oneWayLatencyMs: ONE_WAY_LATENCY_MS, jitterMs: JITTER_MS, lossFraction: 0, retransmitDelayMs: 0};
const SETTLE_TICKS = 300;
const FIRE_WAIT_TICKS = 3 * FIRE_INTERVAL_TICKS;
const ADOPT_WAIT_TICKS = 60;
const FLIGHT_TICKS = 120;
const MISS_WAIT_TICKS = 60;
const VOLLEY_BULLETS = 3;
const BARRAGE_TICKS = 60;
const PUSH_DELAY_TICKS = 30;
const PUSH_WAIT_TICKS = 120;
const PUSH_UNITS = 2;
const AFTER_CORRECTION_TICKS = 60;
const SETTLE_AFTER_RELEASE_TICKS = 60;
const OFFLINE_TICKS = 2 * FIRE_INTERVAL_TICKS;
const LOG_TICKS = 10;
const NO_COUNT = 0;
const ONE = 1;
const NO_REMAINDER = 0;
const SHIP_POSITION: readonly [number, number, number] = [3, -4, 5];
const RESIMULATING = true;
const EVERY_TICK = 1;
const SLOWER_ONE_WAY_LATENCY_MS = 125;
const LATENCY_PHASE_TICKS = 200;
const CATCH_UP_STEPS = 2;
const STEADY_FIRE_TICKS = 30;

interface Shot {
    readonly fireTick: number;
    readonly roots: readonly Entity[];
}

function commandsOf(client: FiringClient): ClientInputCommands {
    return client.session.world.resources.get(ClientInputCommands);
}

function ghostsOf(client: FiringClient): ClientGhosts {
    return client.session.world.resources.get(ClientGhosts);
}

function statsOf(client: FiringClient): NetworkStats {
    return client.session.world.resources.getOrCreate(NetworkStats);
}

function positionOf(world: World, entity: Entity): [number, number, number] {
    const position = world.entityManager.getComponent<LocalPosition>(entity, LocalPosition)!;
    return [position.x, position.y, position.z];
}

function ownShipOf(client: FiringClient): Entity {
    const world = client.session.world;
    return ownedGhostsIn(world).find(ghost => ghost.ownerId === client.session.client.connectionId && world.entityManager.hasComponent(ghost.entity, ActionInput))!.entity;
}

function lastPredictedTickOf(client: FiringClient): number {
    const steps = client.ships.steps;
    for (let i = steps.length - ONE; i >= 0; i--) {
        if (!steps[i].isResimulating) return steps[i].tick;
    }
    return NO_COUNT;
}

function entityCountOf(world: World): number {
    const query = new EntityQuery(world, []);
    const count = query.entityCountIncludingDisabled();
    query.dispose();
    return count;
}

function networkIdOf(world: World, entity: Entity): number {
    return world.entityManager.getComponent<NetworkId>(entity, NetworkId)!.id;
}

function bulletWithId(bullets: readonly Bullet[], id: number): Bullet {
    return bullets.find(bullet => bullet.id === id)!;
}

function tickUntilNextStepFires(rig: PredictedSpawnRig, client: FiringClient): number {
    const commands = commandsOf(client);
    for (let tick = 0; tick < FIRE_WAIT_TICKS; tick++) {
        const tick = commands.predictedTick;
        if (tick % FIRE_INTERVAL_TICKS === NO_REMAINDER && tick > lastPredictedTickOf(client)) return tick;
        rig.tick();
    }
    throw new Error(`no world tick predicted a fire tick within ${FIRE_WAIT_TICKS} ticks`);
}

function fireOnce(rig: PredictedSpawnRig, client: FiringClient): Shot {
    const fireTick = tickUntilNextStepFires(rig, client);
    const world = client.session.world, before = client.fire.spawnedRoots().length;
    pressKey(world, Key.Space);
    rig.tick();
    releaseKey(world, Key.Space);
    return {fireTick, roots: client.fire.spawnedRoots().slice(before)};
}

function firingRig(bulletsPerShot: number = ONE): {rig: PredictedSpawnRig, client: FiringClient} {
    const rig = new PredictedSpawnRig(LATENT_CONDITIONS);
    const client = rig.addClient();
    rig.serverFire.bulletsPerShot = bulletsPerShot;
    client.fire.bulletsPerShot = bulletsPerShot;
    rig.run(SETTLE_TICKS);
    return {rig, client};
}

function tickUntilAdopted(rig: PredictedSpawnRig, client: FiringClient, roots: readonly Entity[]): void {
    const world = client.session.world;
    for (let tick = 0; tick < ADOPT_WAIT_TICKS; tick++) {
        rig.tick();
        expect(bulletsIn(world).map(bullet => bullet.entity).sort((a, b) => a - b)).toEqual([...roots].sort((a, b) => a - b));
        if (roots.every(root => !isProvisionalGhostId(networkIdOf(world, root)))) return;
    }
    throw new Error(`the predicted bullets were not adopted within ${ADOPT_WAIT_TICKS} ticks`);
}

function loadPrefab(world: World, path: string): PrefabAsset {
    return world.resources.get(DataAssets).assets.loadPrefab(path);
}

describe("predicted spawns over a 150 ms round trip with jitter", () => {
    test("a fire input spawns the bullet on the firing client in the same world tick: enabled, PredictedGhost and MovedOutsidePhysics, a provisional NetworkId, at the ship, before the server simulated that tick", () => {
        const {rig, client} = firingRig();
        const world = client.session.world, entities = world.entityManager;
        const shot = fireOnce(rig, client);
        const fired = client.fire.shots.filter(entry => entry.roots.length > NO_COUNT);
        expect(fired.map(entry => [entry.worldTick, entry.tick, entry.isResimulating])).toEqual([[world.time.tickCount, shot.fireTick, false]]);
        const bullets = bulletsIn(world);
        expect(bullets.map(bullet => bullet.entity)).toEqual([...shot.roots]);
        const [bullet] = bullets;
        expect(isProvisionalGhostId(bullet.id)).toBe(true);
        expect(entities.isEnabled(bullet.entity)).toBe(true);
        expect([PredictedGhost, MovedOutsidePhysics, InterpolatedGhost, ExternallyMoved].map(type => entities.hasComponent(bullet.entity, type))).toEqual([true, true, false, false]);
        expect([bullet.x, bullet.y, bullet.z]).toEqual(positionOf(world, ownShipOf(client)));
        expect(entities.getComponent<Ghost>(bullet.entity, Ghost)!.spawnTick).toBe(shot.fireTick);
        expect(ghostsOf(client).pendingSpawns.map(ghost => [ghost.id, ghost.spawnTick, ghost.spawnOrdinal, ghost.root])).toEqual([[bullet.id, shot.fireTick, FIRST_GHOST_SPAWN_ORDINAL, bullet.entity]]);
        expect(rig.serverTick < shot.fireTick).toBe(true);
        expect(bulletsIn(rig.serverWorld)).toEqual([]);
    });

    test("the server's spawn adopts the predicted bullet: same entity, the server's NetworkId, never a duplicate, and it flies without a misprediction or a rollback", () => {
        const {rig, client} = firingRig();
        const world = client.session.world, stats = statsOf(client);
        const resimulatedBefore = stats.resimulatedTickCount;
        const shot = fireOnce(rig, client);
        const [root] = shot.roots;
        const entityCount = entityCountOf(world), startX = positionOf(world, root)[0];
        tickUntilAdopted(rig, client, shot.roots);
        expect(entityCountOf(world)).toBe(entityCount);
        const id = networkIdOf(world, root), serverBullets = bulletsIn(rig.serverWorld);
        expect(serverBullets.map(bullet => bullet.id)).toEqual([id]);
        expect(serverGhostsOf(rig.prediction.rig).ghostWithId(id)!.spawnTick).toBe(shot.fireTick);
        const ghosts = ghostsOf(client), ghost = ghosts.ghostWithId(id)!;
        expect([ghost.root, ghost.isPredicted, ghost.isPendingSpawn, ghosts.pendingSpawns.length]).toEqual([root, true, false, NO_COUNT]);
        for (let tick = 0; tick < FLIGHT_TICKS; tick++) {
            rig.tick();
            expect(bulletsIn(world).map(bullet => bullet.entity)).toEqual([root]);
        }
        expect(entityCountOf(world)).toBe(entityCount);
        expect([stats.mispredictionCount, stats.resimulatedTickCount, stats.predictedSpawnMissCount]).toEqual([NO_COUNT, resimulatedBefore, NO_COUNT]);
        expect(positionOf(world, root)[0] > startX).toBe(true);
        expect(world.entityManager.hasComponent(root, InterpolatedGhost)).toBe(false);
    });

    test("several bullets in one tick are matched to the server's by ordinal, each to the one with its own velocity", () => {
        const {rig, client} = firingRig(VOLLEY_BULLETS);
        const world = client.session.world, stats = statsOf(client);
        const shot = fireOnce(rig, client);
        expect(shot.roots.length).toBe(VOLLEY_BULLETS);
        expect(ghostsOf(client).pendingSpawns.map(ghost => [ghost.root, ghost.spawnOrdinal])).toEqual(shot.roots.map((root, ordinal) => [root, ordinal]));
        tickUntilAdopted(rig, client, shot.roots);
        rig.run(FLIGHT_TICKS);
        const serverBullets = bulletsIn(rig.serverWorld), serverGhosts = serverGhostsOf(rig.prediction.rig);
        shot.roots.forEach((root, ordinal) => {
            const id = networkIdOf(world, root);
            expect(bulletWithId(serverBullets, id).yUnitsPerSecond).toBe(ordinal * BULLET_SPREAD_UNITS_PER_SECOND);
            expect(bulletWithId(bulletsIn(world), id).yUnitsPerSecond).toBe(ordinal * BULLET_SPREAD_UNITS_PER_SECOND);
            expect([serverGhosts.ghostWithId(id)!.spawnTick, serverGhosts.ghostWithId(id)!.spawnOrdinal]).toEqual([shot.fireTick, ordinal]);
        });
        expect(bulletsIn(world).length).toBe(VOLLEY_BULLETS);
        expect([stats.mispredictionCount, stats.predictedSpawnMissCount]).toEqual([NO_COUNT, NO_COUNT]);
    });

    test("a shot the server refuses is destroyed as soon as the newest snapshot is more than PREDICTED_SPAWN_MISS_MARGIN_TICKS past its spawn tick, and counted", () => {
        const {rig, client} = firingRig();
        const world = client.session.world, stats = statsOf(client), ghosts = ghostsOf(client);
        rig.serverFire.refusedTick = tickUntilNextStepFires(rig, client);
        const shot = fireOnce(rig, client);
        expect(shot.fireTick).toBe(rig.serverFire.refusedTick);
        const [root] = shot.roots;
        let missedAt = Number.NaN;
        for (let tick = 0; tick < MISS_WAIT_TICKS && Number.isNaN(missedAt); tick++) {
            rig.tick();
            const isPast = ghosts.newestServerTick - shot.fireTick > PREDICTED_SPAWN_MISS_MARGIN_TICKS;
            expect([world.entityManager.exists(root), stats.predictedSpawnMissCount]).toEqual(isPast ? [false, ONE] : [true, NO_COUNT]);
            if (isPast) missedAt = ghosts.newestServerTick;
        }
        expect(missedAt > shot.fireTick + PREDICTED_SPAWN_MISS_MARGIN_TICKS).toBe(true);
        expect([ghosts.pendingSpawns.length, bulletsIn(world).length, bulletsIn(rig.serverWorld).length, stats.mispredictionCount]).toEqual([NO_COUNT, NO_COUNT, NO_COUNT, NO_COUNT]);
        rig.run(FLIGHT_TICKS);
        expect(stats.predictedSpawnMissCount).toBe(ONE);
    });

    test("a bullet fired on the first of two catch-up steps misses that update's second step, so a re-simulation places it and it never mispredicts", () => {
        const rig = new PredictedSpawnRig(LATENT_CONDITIONS);
        const client = rig.addClient();
        const world = client.session.world, stats = statsOf(client), network = rig.prediction.rig.sessions.network;
        world.getOrCreateSystem(AimWriter).enabled = false;
        rig.serverFire.fireIntervalTicks = EVERY_TICK;
        client.fire.fireIntervalTicks = EVERY_TICK;
        rig.run(SETTLE_TICKS);
        pressKey(world, Key.Space);
        rig.run(STEADY_FIRE_TICKS);
        const resimulatedBefore = stats.resimulatedTickCount;
        network.conditions = {...LATENT_CONDITIONS, oneWayLatencyMs: SLOWER_ONE_WAY_LATENCY_MS};
        rig.run(LATENCY_PHASE_TICKS);
        releaseKey(world, Key.Space);
        rig.run(SETTLE_AFTER_RELEASE_TICKS);
        const catchUpWorldTicks = new Set(client.advances.records.filter(record => record.ticksAdvanced === CATCH_UP_TICKS_ADVANCED).map(record => record.worldTick));
        const firstCatchUpSteps = client.fire.shots.filter(shot => {
            if (shot.isResimulating || shot.roots.length === NO_COUNT || !catchUpWorldTicks.has(shot.worldTick)) return false;
            const steps = client.ships.steps.filter(step => step.worldTick === shot.worldTick && !step.isResimulating);
            return steps.length === CATCH_UP_STEPS && steps[0].tick === shot.tick;
        });
        expect(firstCatchUpSteps.length > NO_COUNT).toBe(true);
        expect(stats.resimulatedTickCount > resimulatedBefore).toBe(true);
        expect([stats.mispredictionCount, stats.predictedSpawnMissCount]).toEqual([NO_COUNT, NO_COUNT]);
    });

    test("a rollback while bullets are in flight re-simulates without spawning again, keeps the unsent ones on their own history, and only the ship mispredicts", () => {
        const {rig, client} = firingRig();
        const world = client.session.world, stats = statsOf(client), ghosts = ghostsOf(client);
        pressKey(world, Key.Space);
        rig.run(BARRAGE_TICKS);
        const pushTick = rig.serverTick + PUSH_DELAY_TICKS;
        rig.prediction.pusher.pushTick = pushTick;
        rig.prediction.pusher.pushUnits = PUSH_UNITS;
        let unsentAtCorrection = NO_COUNT;
        for (let tick = 0; tick < PUSH_WAIT_TICKS && stats.mispredictionCount === NO_COUNT; tick++) {
            rig.tick();
            expect(bulletsIn(world).length).toBe(client.fire.spawnedRoots().length);
            if (stats.mispredictionCount !== NO_COUNT) unsentAtCorrection = ghosts.pendingSpawns.filter(ghost => ghost.spawnTick > ghosts.newestServerTick).length;
        }
        expect(stats.mispredictionCount).toBe(ONE);
        expect(unsentAtCorrection > NO_COUNT).toBe(true);
        for (let tick = 0; tick < AFTER_CORRECTION_TICKS; tick++) {
            rig.tick();
            expect(bulletsIn(world).length).toBe(client.fire.spawnedRoots().length);
        }
        releaseKey(world, Key.Space);
        rig.run(SETTLE_AFTER_RELEASE_TICKS);
        const resimulatedShots = client.fire.shots.filter(shot => shot.isResimulating);
        expect(resimulatedShots.length > NO_COUNT).toBe(true);
        expect(resimulatedShots.every(shot => shot.attempted === ONE && shot.roots.length === NO_COUNT)).toBe(true);
        const roots = client.fire.spawnedRoots();
        expect(new Set(roots).size).toBe(roots.length);
        expect(bulletsIn(world).map(bullet => bullet.entity).sort((a, b) => a - b)).toEqual([...roots].sort((a, b) => a - b));
        expect(bulletsIn(world).map(bullet => bullet.id)).toEqual(bulletsIn(rig.serverWorld).map(bullet => bullet.id));
        expect([stats.mispredictionCount, stats.predictedSpawnMissCount, ghosts.pendingSpawns.length]).toEqual([ONE, NO_COUNT, NO_COUNT]);
    });

    test("another client sees the bullet as an interpolated ghost and never predicts or spawns it", () => {
        const rig = new PredictedSpawnRig(LATENT_CONDITIONS);
        const shooter = rig.addClient(), viewer = rig.addClient();
        rig.run(SETTLE_TICKS);
        const shot = fireOnce(rig, shooter);
        tickUntilAdopted(rig, shooter, shot.roots);
        rig.run(FLIGHT_TICKS);
        const id = networkIdOf(shooter.session.world, shot.roots[0]);
        const seen = bulletsIn(viewer.session.world);
        expect(seen.map(bullet => [bullet.id, bullet.isInterpolated, bullet.isPredicted])).toEqual([[id, true, false]]);
        expect(bulletsIn(shooter.session.world).map(bullet => [bullet.id, bullet.isInterpolated, bullet.isPredicted])).toEqual([[id, false, true]]);
        expect(viewer.fire.spawnedRoots()).toEqual([]);
        expect([ghostsOf(viewer).pendingSpawns.length, ghostsOf(viewer).ghostWithId(id)!.isPredicted, statsOf(viewer).predictedSpawnMissCount]).toEqual([NO_COUNT, false, NO_COUNT]);
    });

    test("on a connected client spawnGhost spawns nothing while re-simulating, nor for a prefab that is not OwnerPredicted", () => {
        const {rig, client} = firingRig();
        const world = client.session.world, prediction = world.resources.get(PredictionTick);
        const commands = commandBufferOf(world), entityCount = entityCountOf(world);
        expect(spawnGhost(world, commands, loadPrefab(world, ROCK_PREFAB_PATH))).toBeUndefined();
        prediction.startStep(prediction.tick, RESIMULATING);
        expect(spawnGhost(world, commands, loadPrefab(world, BULLET_PREFAB_PATH))).toBeUndefined();
        rig.tick();
        expect([entityCountOf(world), ghostsOf(client).pendingSpawns.length]).toEqual([entityCount, NO_COUNT]);
    });

    test("a Ghost spawned on a connected client by PrefabSpawner.spawn is logged once as unsupported and left alone", () => {
        const {rig, client} = firingRig();
        const world = client.session.world;
        const warnings = consoleMessagesDuring("warn", () => {
            const first = spawnPrefab(world, BULLET_PREFAB_PATH).root;
            rig.run(LOG_TICKS);
            spawnPrefab(world, BULLET_PREFAB_PATH);
            rig.run(LOG_TICKS);
            expect([world.entityManager.exists(first), world.entityManager.hasComponent(first, NetworkId)]).toEqual([true, false]);
        });
        expect(warnings.length).toBe(ONE);
        expect(warnings[0].startsWith("GhostReceiveSystem: this connected client has an entity with a Ghost that neither the server sent nor spawnGhost spawned")).toBe(true);
        expect(ghostsOf(client).pendingSpawns.length).toBe(NO_COUNT);
    });

    test("a Ghost of the title screen is fine when the game clears it in the frame in which it finds itself connected", () => {
        const rig = new PredictedSpawnRig(LATENT_CONDITIONS), {world, client} = rig.addClient().session, {root} = spawnPrefab(world, BULLET_PREFAB_PATH);
        const warnings = consoleMessagesDuring("warn", () => {
            for (let tick = 0; tick < SETTLE_TICKS && client.state !== NetworkClientState.Connected; tick++) rig.tick();
            expect(client.state).toBe(NetworkClientState.Connected);
            world.entityManager.destroyEntity(root);
            rig.run(LOG_TICKS);
        });
        expect(warnings).toEqual([]);
    });
});

describe("spawnGhost on server and offline worlds", () => {
    test("offline, a predicted system's spawnGhost spawns normally, stamped with the world tick, and the engine's MotionSystem moves it", () => {
        const world = new World({platform: new MemoryPlatform({files: replicationProjectFiles()})});
        new SceneManager(world, replicationRegistry());
        world.resources.insert(pilotInputMap());
        createSystems(world, [EntityCommandBufferSystem, BulletFireSystem, MotionSystem], NetworkRoles.ClientAndServer);
        const fire = world.getOrCreateSystem(BulletFireSystem), entities = world.entityManager;
        const input = new ActionInput(), actions = resolveInputActions(world, PILOT_ACTIONS);
        sizeActionInput(input, world.resources.getOrCreate(Input).actionCount);
        input.held[actions.fire] = ACTION_HELD;
        entities.createEntity("ship", [new LocalPosition(...SHIP_POSITION), input, new GhostOwner()]);
        for (let tick = 0; tick < OFFLINE_TICKS; tick++) world.step(RIG_TICK_MS);
        const fired = fire.shots.filter(shot => shot.roots.length > NO_COUNT);
        expect(fired.map(shot => [shot.tick, shot.worldTick, shot.isResimulating])).toEqual([[FIRE_INTERVAL_TICKS, FIRE_INTERVAL_TICKS, false], [OFFLINE_TICKS, OFFLINE_TICKS, false]]);
        const [first] = fired[0].roots;
        expect(entities.getComponent<Ghost>(first, Ghost)!.spawnTick).toBe(FIRE_INTERVAL_TICKS);
        expect([NetworkId, PredictedGhost, MovedOutsidePhysics].map(type => entities.hasComponent(first, type))).toEqual([false, false, false]);
        const movedTicks = OFFLINE_TICKS - FIRE_INTERVAL_TICKS;
        expect(positionOf(world, first)[0]).toBeCloseTo(SHIP_POSITION[0] + movedTicks * BULLET_UNITS_PER_SECOND * RIG_TICK_MS / MS_PER_SECOND);
    });

    test("on a server, spawnGhost stamps the world tick; owned OwnerPredicted spawns get ordinals per owner, tick and prefab in creation order, and only the owner's spawn record carries the key", () => {
        const rig = new ReplicationRig();
        const owner = joinedProbe(rig), other = joinedProbe(rig);
        const world = rig.server.world, commands = commandBufferOf(world), entities = world.entityManager;
        const bullet = loadPrefab(world, BULLET_PREFAB_PATH), ship = loadPrefab(world, SHIP_PREFAB_PATH), rock = loadPrefab(world, ROCK_PREFAB_PATH);
        const spawnTick = world.time.tickCount;
        const spawnOwned = (prefab: PrefabAsset, ownerId: number): Entity => {
            const spawned = spawnGhost(world, commands, prefab)!;
            spawned.rootComponent(GhostOwner).connectionId = ownerId;
            return spawned.root;
        };
        const firstOwned = spawnOwned(bullet, owner.connectionId);
        const otherOwned = spawnOwned(bullet, other.connectionId);
        const secondOwned = spawnOwned(bullet, owner.connectionId);
        const ownedShip = spawnOwned(ship, owner.connectionId);
        const unowned = spawnOwned(bullet, NO_GHOST_OWNER);
        const rockRoot = spawnGhost(world, commands, rock)!.root;
        runSnapshots(rig, [owner, other], ONE + ONE);
        const idOf = (entity: Entity): number => networkIdOf(world, entity);
        const keysOf = (pairs: [Entity, number][]): [number, number, number][] => pairs.map(([entity, ordinal]): [number, number, number] => [idOf(entity), spawnTick, ordinal]).sort((a, b) => a[0] - b[0]);
        expect(owner.predictedSpawnKeys().sort((a, b) => a[0] - b[0])).toEqual(keysOf([[firstOwned, FIRST_GHOST_SPAWN_ORDINAL], [secondOwned, FIRST_GHOST_SPAWN_ORDINAL + ONE], [ownedShip, FIRST_GHOST_SPAWN_ORDINAL]]));
        expect(other.predictedSpawnKeys()).toEqual(keysOf([[otherOwned, FIRST_GHOST_SPAWN_ORDINAL]]));
        const ghosts = serverGhostsOf(rig);
        expect([unowned, rockRoot].map(entity => ghosts.ghostWithId(idOf(entity))!.spawnOrdinal)).toEqual([NO_GHOST_SPAWN_ORDINAL, NO_GHOST_SPAWN_ORDINAL]);
        const spawnedRoots = [firstOwned, otherOwned, secondOwned, ownedShip, unowned, rockRoot];
        expect(spawnedRoots.map(entity => entities.getComponent<Ghost>(entity, Ghost)!.spawnTick)).toEqual(spawnedRoots.map(() => spawnTick));
        expect(new Ghost().spawnTick).toBe(NO_GHOST_SPAWN_TICK);
    });
});
