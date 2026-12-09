import {describe, expect, test} from "../testing/harness";
import {createSystems, NetworkRoles, World} from "../core";
import type {Entity} from "../core";
import {resolveInputActions} from "../input/inputActionResolution";
import {Key} from "../input/key";
import {ExternallyMoved, MovedOutsidePhysics} from "../motion/externallyMoved";
import {ownedGhostsIn, PILOT_ACTIONS, pilotInputMap} from "../testing/inputCommandRig";
import {pressKey, releaseKey} from "../testing/keyPresses";
import type {OwnedGhost} from "../testing/inputCommandRig";
import type {MemoryNetworkConditions} from "../testing/memoryNetwork";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {PredictionRig, SHIP_UNITS_PER_TICK, ShipMoveSystem} from "../testing/predictionRig";
import type {DrawnOffset, PredictingClient, ShipPosition} from "../testing/predictionRig";
import {RIG_TICK_MS} from "../testing/replicationRig";
import {LocalPosition} from "../translation/localPosition";
import {ActionInput, actionInputHeld} from "./actionInput";
import {CATCH_UP_TICKS_ADVANCED, HOLD_TICKS_ADVANCED} from "./clientInputCommands";
import {ClientGhosts} from "./clientGhosts";
import {InterpolatedGhost} from "./interpolatedGhost";
import {DEFAULT_CORRECTION_SMOOTHING_MS, DEFAULT_CORRECTION_SNAP_DISTANCE_UNITS} from "./networkSettings";
import {NetworkStats} from "./networkStats";
import {PredictedGhost} from "./predictedGhost";

const ONE_WAY_LATENCY_MS = 75;
const JITTER_MS = 20;
const LATENT_CONDITIONS: MemoryNetworkConditions = {oneWayLatencyMs: ONE_WAY_LATENCY_MS, jitterMs: JITTER_MS, lossFraction: 0, retransmitDelayMs: 0};
const SLOWER_ONE_WAY_LATENCY_MS = 125;
const FASTER_ONE_WAY_LATENCY_MS = 40;
const SETTLE_TICKS = 300;
const LATENCY_PHASE_TICKS = 200;
const SPAWN_WAIT_TICKS = 100;
const SCRIPT_TICKS = 600;
const PRESS_RIGHT_AT = 20;
const RELEASE_RIGHT_AT = 140;
const PRESS_LEFT_AT = 200;
const RELEASE_LEFT_AT = 330;
const PRESS_BOTH_AT = 400;
const RELEASE_BOTH_AT = 470;
const MIN_COMPARED_TICKS = 500;
const PUSH_DELAY_TICKS = 30;
const PUSH_WAIT_TICKS = 120;
const AFTER_CORRECTION_TICKS = 60;
const SMALL_PUSH_UNITS = 2;
const LARGE_PUSH_UNITS = 5 * DEFAULT_CORRECTION_SNAP_DISTANCE_UNITS;
const FRAMES_TO_BLEND_OUT = Math.ceil(DEFAULT_CORRECTION_SMOOTHING_MS / RIG_TICK_MS);
const NO_MISPREDICTIONS = 0;
const ONE_MISPREDICTION = 1;
const NO_UNITS = 0;
const OFFLINE_TICKS = 3;
const TWO_CLIENT_TICKS = 120;
const INTERPOLATION_CATCH_UP_TICKS = 60;
const NO_STEPS = 0;
const ONE_STEP = 1;
const ONE_TICK = 1;
const TAP_ARRIVAL_TICKS = 60;

function ownShipOf(client: PredictingClient): OwnedGhost {
    return ownedGhostsIn(client.session.world).find(ghost => ghost.ownerId === client.session.client.connectionId)!;
}

function shipOwnedBy(client: PredictingClient, connectionId: number): OwnedGhost {
    return ownedGhostsIn(client.session.world).find(ghost => ghost.ownerId === connectionId)!;
}

function positionOf(world: World, entity: Entity): readonly [number, number, number] {
    const position = world.entityManager.getComponent<LocalPosition>(entity, LocalPosition)!;
    return [position.x, position.y, position.z];
}

function statsOf(client: PredictingClient): NetworkStats {
    return client.session.world.resources.get(NetworkStats);
}

function samePosition(a: ShipPosition, b: ShipPosition): boolean {
    return a.x === b.x && a.y === b.y && a.z === b.z;
}

function offsetLength(offset: DrawnOffset): number {
    return Math.hypot(offset.x, offset.y, offset.z);
}

function normalStepsIn(client: PredictingClient, worldTick: number): number[] {
    return client.ships.steps.filter(step => step.worldTick === worldTick && !step.isResimulating).map(step => step.tick);
}

function scriptKeys(world: World, tick: number): void {
    if (tick === PRESS_RIGHT_AT) pressKey(world, Key.D);
    if (tick === RELEASE_RIGHT_AT) releaseKey(world, Key.D);
    if (tick === PRESS_LEFT_AT) pressKey(world, Key.A);
    if (tick === RELEASE_LEFT_AT) releaseKey(world, Key.A);
    if (tick === PRESS_BOTH_AT) {
        pressKey(world, Key.A);
        pressKey(world, Key.D);
    }
    if (tick === RELEASE_BOTH_AT) {
        releaseKey(world, Key.A);
        releaseKey(world, Key.D);
    }
}

interface Correction {
    readonly worldTick: number;
    readonly frame: number;
    readonly pushTick: number;
}

function pushAndWaitForCorrection(rig: PredictionRig, client: PredictingClient, pushUnits: number): Correction {
    const world = client.session.world, stats = statsOf(client);
    const mispredictionsBefore = stats.mispredictionCount;
    const pushTick = rig.serverTick + PUSH_DELAY_TICKS;
    rig.pusher.pushTick = pushTick;
    rig.pusher.pushUnits = pushUnits;
    for (let tick = 0; tick < PUSH_WAIT_TICKS; tick++) {
        rig.tick();
        if (stats.mispredictionCount !== mispredictionsBefore) return {worldTick: world.time.tickCount, frame: world.time.frameCount, pushTick};
    }
    throw new Error(`the push at server tick ${pushTick} caused no misprediction within ${PUSH_WAIT_TICKS} ticks`);
}

describe("owner prediction over a 150 ms round trip with jitter", () => {
    test("the owner's ship spawns enabled at once, tagged PredictedGhost and MovedOutsidePhysics, before the interpolation clock reaches its spawn tick", () => {
        const rig = new PredictionRig(LATENT_CONDITIONS);
        const client = rig.addClient();
        const world = client.session.world, entities = world.entityManager;
        let ship: OwnedGhost | undefined;
        for (let tick = 0; tick < SPAWN_WAIT_TICKS && ship === undefined; tick++) {
            rig.tick();
            ship = ownedGhostsIn(world)[0];
        }
        const ghosts = world.resources.get(ClientGhosts), ghost = ghosts.ghostWithId(ship!.ghostId)!;
        expect(ghosts.clockTick < ghost.spawnTick).toBe(true);
        expect(entities.isEnabled(ship!.entity)).toBe(true);
        expect([PredictedGhost, MovedOutsidePhysics, InterpolatedGhost, ExternallyMoved].map(type => entities.hasComponent(ship!.entity, type))).toEqual([true, true, false, false]);
        expect([ghost.isPredicted, ghosts.predictedGhosts.length]).toEqual([true, 1]);
    });

    test("a key press moves the predicted ship on the same world tick, while the server has not moved it yet", () => {
        const rig = new PredictionRig(LATENT_CONDITIONS);
        const client = rig.addClient();
        rig.run(SETTLE_TICKS);
        const world = client.session.world, ship = ownShipOf(client);
        const serverShip = ownedGhostsIn(rig.serverWorld)[0];
        const [beforeX] = positionOf(world, ship.entity), [serverBeforeX] = positionOf(rig.serverWorld, serverShip.entity);
        pressKey(world, Key.D);
        rig.tick();
        expect(normalStepsIn(client, world.time.tickCount).length).toBe(ONE_STEP);
        expect(positionOf(world, ship.entity)[0]).toBe(beforeX + SHIP_UNITS_PER_TICK);
        expect(positionOf(rig.serverWorld, serverShip.entity)[0]).toBe(serverBeforeX);
    });

    test("a key tapped within one frame reaches the server's ActionInput for exactly one tick and moves both ships one step", () => {
        const rig = new PredictionRig(LATENT_CONDITIONS);
        const client = rig.addClient();
        rig.run(SETTLE_TICKS);
        const world = client.session.world, ship = ownShipOf(client);
        const serverShip = ownedGhostsIn(rig.serverWorld)[0];
        const serverInput = rig.serverWorld.entityManager.getComponent<ActionInput>(serverShip.entity, ActionInput)!;
        const right = resolveInputActions(rig.serverWorld, PILOT_ACTIONS).right;
        const [beforeX] = positionOf(world, ship.entity), [serverBeforeX] = positionOf(rig.serverWorld, serverShip.entity);
        pressKey(world, Key.D);
        releaseKey(world, Key.D);
        let serverTicksHeld = 0;
        for (let tick = 0; tick < TAP_ARRIVAL_TICKS; tick++) {
            rig.tick();
            if (actionInputHeld(serverInput, right)) serverTicksHeld++;
        }
        expect(serverTicksHeld).toBe(ONE_TICK);
        expect(positionOf(world, ship.entity)[0]).toBe(beforeX + SHIP_UNITS_PER_TICK);
        expect(positionOf(rig.serverWorld, serverShip.entity)[0]).toBe(serverBeforeX + SHIP_UNITS_PER_TICK);
        expect(statsOf(client).mispredictionCount).toBe(NO_MISPREDICTIONS);
    });

    test("deterministic movement never mispredicts over a long run, re-simulates only once to place the new ship, and every predicted tick equals the server's", () => {
        const rig = new PredictionRig(LATENT_CONDITIONS);
        const client = rig.addClient();
        rig.run(SETTLE_TICKS);
        const world = client.session.world, stats = statsOf(client);
        const resimulatedAtSettle = stats.resimulatedTickCount;
        expect(resimulatedAtSettle > NO_STEPS).toBe(true);
        for (let tick = 1; tick <= SCRIPT_TICKS; tick++) {
            scriptKeys(world, tick);
            rig.tick();
        }
        expect([stats.mispredictionCount, stats.resimulatedTickCount]).toEqual([NO_MISPREDICTIONS, resimulatedAtSettle]);
        const shipId = ownShipOf(client).ghostId;
        const predicted = client.ships.positionsOf(shipId), served = rig.serverShips.positionsOf(shipId);
        let compared = 0;
        for (const [tick, position] of predicted) {
            const server = served.get(tick);
            if (server === undefined) continue;
            expect(samePosition(position, server)).toBe(true);
            compared++;
        }
        expect(compared >= MIN_COMPARED_TICKS).toBe(true);
        const xs = [...predicted.values()].map(position => position.x);
        expect(Math.max(...xs) > Math.min(...xs)).toBe(true);
    });

    test("a server-only push mispredicts once; the rollback re-simulates to the server state plus the replayed inputs, and the drawn offset starts at the error and blends out within correctionSmoothingMs", () => {
        const rig = new PredictionRig(LATENT_CONDITIONS);
        const client = rig.addClient();
        rig.run(SETTLE_TICKS);
        const world = client.session.world, stats = statsOf(client);
        const resimulatedBefore = stats.resimulatedTickCount;
        pressKey(world, Key.D);
        const correction = pushAndWaitForCorrection(rig, client, SMALL_PUSH_UNITS);
        expect(stats.resimulatedTickCount > resimulatedBefore).toBe(true);
        rig.run(AFTER_CORRECTION_TICKS);
        expect(stats.mispredictionCount).toBe(ONE_MISPREDICTION);

        const shipId = ownShipOf(client).ghostId;
        const served = rig.serverShips.positionsOf(shipId);
        let correctedTicks = 0, stalePushedTicks = 0;
        for (const [tick, position] of client.ships.positionsOf(shipId)) {
            const server = served.get(tick);
            if (server === undefined) continue;
            if (position.worldTick >= correction.worldTick) {
                expect(samePosition(position, server)).toBe(true);
                correctedTicks++;
            } else if (tick >= correction.pushTick && !samePosition(position, server)) {
                stalePushedTicks++;
            }
        }
        expect(correctedTicks >= AFTER_CORRECTION_TICKS).toBe(true);
        expect(stalePushedTicks > NO_STEPS).toBe(true);

        const offsets = client.drawn.offsets;
        const before = offsets.filter(offset => offset.frame < correction.frame), after = offsets.filter(offset => offset.frame >= correction.frame);
        expect(before.every(offset => offsetLength(offset) === NO_UNITS)).toBe(true);
        expect([after[0].frame, after[0].x, after[0].y, after[0].z]).toEqual([correction.frame, NO_UNITS, -SMALL_PUSH_UNITS, NO_UNITS]);
        for (let i = 1; i < after.length; i++) {
            expect(offsetLength(after[i]) <= offsetLength(after[i - 1])).toBe(true);
            expect(offsetLength(after[i]) <= SMALL_PUSH_UNITS).toBe(true);
        }
        expect(offsetLength(after[FRAMES_TO_BLEND_OUT - 1]) > NO_UNITS).toBe(true);
        expect(after.slice(FRAMES_TO_BLEND_OUT).every(offset => offsetLength(offset) === NO_UNITS)).toBe(true);
    });

    test("a correction farther than correctionSnapDistanceUnits snaps: the simulation is corrected and nothing is blended", () => {
        const rig = new PredictionRig(LATENT_CONDITIONS);
        const client = rig.addClient();
        rig.run(SETTLE_TICKS);
        const correction = pushAndWaitForCorrection(rig, client, LARGE_PUSH_UNITS);
        rig.run(AFTER_CORRECTION_TICKS);
        expect(statsOf(client).mispredictionCount).toBe(ONE_MISPREDICTION);
        const world = client.session.world, ship = ownShipOf(client);
        expect(positionOf(world, ship.entity)[1]).toBe(LARGE_PUSH_UNITS);
        expect(client.drawn.offsets.filter(offset => offset.frame >= correction.frame).every(offset => offsetLength(offset) === NO_UNITS)).toBe(true);
    });

    test("another client sees the ship interpolated and its predicted systems never touch it; once the keys are released the interpolated x and y reach the server's", () => {
        const rig = new PredictionRig(LATENT_CONDITIONS);
        const first = rig.addClient(), second = rig.addClient();
        rig.run(SETTLE_TICKS);
        pressKey(first.session.world, Key.D);
        pressKey(second.session.world, Key.A);
        rig.run(TWO_CLIENT_TICKS);
        releaseKey(first.session.world, Key.D);
        releaseKey(second.session.world, Key.A);
        rig.run(INTERPOLATION_CATCH_UP_TICKS);
        for (const [viewer, owner] of [[first, second], [second, first]] as const) {
            const world = viewer.session.world, entities = world.entityManager;
            const own = ownShipOf(viewer), other = shipOwnedBy(viewer, owner.session.client.connectionId);
            expect([entities.hasComponent(own.entity, PredictedGhost), entities.hasComponent(own.entity, InterpolatedGhost)]).toEqual([true, false]);
            expect([entities.hasComponent(other.entity, PredictedGhost), entities.hasComponent(other.entity, InterpolatedGhost)]).toEqual([false, true]);
            expect([viewer.ships.touchedGhostIds.has(own.ghostId), viewer.ships.touchedGhostIds.has(other.ghostId)]).toEqual([true, false]);
            const serverShip = ownedGhostsIn(rig.serverWorld).find(ghost => ghost.ghostId === other.ghostId)!;
            const [x, y] = positionOf(world, other.entity), [serverX, serverY] = positionOf(rig.serverWorld, serverShip.entity);
            expect([x, y]).toEqual([serverX, serverY]);
            expect(x).not.toBe(NO_UNITS);
            expect(statsOf(viewer).mispredictionCount).toBe(NO_MISPREDICTIONS);
        }
    });

    test("a hold tick runs no predicted step and a catch-up tick runs two consecutive ticks; every world tick runs exactly predictedTicksAdvanced steps", () => {
        const rig = new PredictionRig(LATENT_CONDITIONS);
        const client = rig.addClient();
        rig.run(SETTLE_TICKS);
        rig.rig.sessions.network.conditions = {...LATENT_CONDITIONS, oneWayLatencyMs: SLOWER_ONE_WAY_LATENCY_MS};
        rig.run(LATENCY_PHASE_TICKS);
        rig.rig.sessions.network.conditions = {...LATENT_CONDITIONS, oneWayLatencyMs: FASTER_ONE_WAY_LATENCY_MS};
        rig.run(LATENCY_PHASE_TICKS);
        const records = client.advances.records;
        for (const record of records) expect(normalStepsIn(client, record.worldTick).length).toBe(record.ticksAdvanced);
        const holds = records.filter(record => record.ticksAdvanced === HOLD_TICKS_ADVANCED);
        const catchUps = records.filter(record => record.ticksAdvanced === CATCH_UP_TICKS_ADVANCED);
        expect(holds.length > NO_STEPS && catchUps.length > NO_STEPS).toBe(true);
        for (const record of catchUps) {
            const [skipped, current] = normalStepsIn(client, record.worldTick);
            expect(current - skipped).toBe(ONE_TICK);
        }
    });
});

describe("PredictedSimulationGroup without a connection", () => {
    test("the server updates it once per tick at its own tick, never re-simulating", () => {
        const rig = new PredictionRig(LATENT_CONDITIONS);
        rig.addClient();
        rig.run(SETTLE_TICKS);
        const steps = rig.serverShips.steps;
        expect(steps.length).toBe(SETTLE_TICKS);
        expect(steps.every((step, index) => step.worldTick === index + ONE_TICK && step.tick === step.worldTick && !step.isResimulating)).toBe(true);
    });

    test("an offline world updates it once per tick, and its predicted systems move local entities from ActionInput", () => {
        const world = new World({platform: new MemoryPlatform()});
        world.resources.insert(pilotInputMap());
        createSystems(world, [ShipMoveSystem], NetworkRoles.ClientAndServer);
        const ships = world.getOrCreateSystem(ShipMoveSystem);
        const ship = world.entityManager.createEntity("ship", [new LocalPosition(), new ActionInput()]);
        for (let tick = 0; tick < OFFLINE_TICKS; tick++) world.step(RIG_TICK_MS);
        expect(ships.steps.map(step => [step.worldTick, step.tick, step.isResimulating])).toEqual([[1, 1, false], [2, 2, false], [3, 3, false]]);
        expect(positionOf(world, ship)).toEqual([NO_UNITS, NO_UNITS, NO_UNITS]);
    });
});
