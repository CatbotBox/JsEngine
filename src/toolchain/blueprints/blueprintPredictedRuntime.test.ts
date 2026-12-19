import {describe, expect, test} from "../../engine/testing/harness";
import {commandBufferOf, createSystems, ENTITIES_INCLUDING_DISABLED, NetworkRoles, System} from "../../engine/core";
import type {Entity, World} from "../../engine/core";
import {Key} from "../../engine/input/key";
import {ActionInput} from "../../engine/network/actionInput";
import {GhostOwner} from "../../engine/network/ghostOwner";
import {InterpolatedGhost} from "../../engine/network/interpolatedGhost";
import {NetworkId} from "../../engine/network/networkId";
import {NetworkStats} from "../../engine/network/networkStats";
import {DataAssets} from "../../engine/scene/dataAssets";
import {consoleMessagesDuring} from "../../engine/testing/consoleCapture";
import {ownedGhostsIn, pilotInputMap} from "../../engine/testing/inputCommandRig";
import type {OwnedGhost} from "../../engine/testing/inputCommandRig";
import {pressKey, releaseKey} from "../../engine/testing/keyPresses";
import type {MemoryNetworkConditions} from "../../engine/testing/memoryNetwork";
import type {ClientSession} from "../../engine/testing/networkSessions";
import {bulletsIn} from "../../engine/testing/predictedSpawnRig";
import {ShipPusher, ShipSpawner} from "../../engine/testing/predictionRig";
import {BULLET_PREFAB_PATH} from "../../engine/testing/replicationPrefabs";
import {ReplicationRig} from "../../engine/testing/replicationRig";
import {LocalPosition} from "../../engine/translation/localPosition";
import {Glider, GliderSystem} from "./fixtures/generated/predicted";
import {GlideLog} from "./fixtures/scripts/glideLog";
import type {GlideRecord} from "./fixtures/scripts/glideLog";

const ONE_WAY_LATENCY_MS = 75;
const JITTER_MS = 20;
const LATENT_CONDITIONS: MemoryNetworkConditions = {oneWayLatencyMs: ONE_WAY_LATENCY_MS, jitterMs: JITTER_MS, lossFraction: 0, retransmitDelayMs: 0};
const SETTLE_TICKS = 300;
const RIGHT_TAPS = 6;
const GLIDE_UNITS_PER_TICK = 0.25;
const PUSH_DELAY_TICKS = 30;
const PUSH_WAIT_TICKS = 120;
const PUSH_UNITS = 2;
const CONVERGE_TICKS = 120;
const GLIDE_TEXT = "glide";
const ONE_BULLET = 1;
const NO_MISSES = 0;
const ROLL_MIN = 0;
const ROLL_MAX = 100;
const DIE_FACES = [1, 2, 3, 4, 5, 6];
const MIN_COMPARED_TICKS = 200;

interface GliderRun {
    readonly server: World;
    readonly client: World;
    readonly prints: readonly string[];
    readonly mispredictions: number;
    readonly expectedX: number;
    readonly expectedY: number;
}

class GliderFitter extends System {
    private readonly ships = this.createEntityQuery([ActionInput, GhostOwner, NetworkId, LocalPosition], [Glider, InterpolatedGhost]);

    public onUpdate(): void {
        const bullet = this.world.resources.get(DataAssets).assets.loadPrefab(BULLET_PREFAB_PATH);
        const commands = commandBufferOf(this.world);
        this.ships.stream({read: {owner: GhostOwner}}, ENTITIES_INCLUDING_DISABLED).consume(({entity}) => {
            const glider = new Glider();
            glider.bullet = bullet;
            commands.addComponent(entity, glider);
        });
    }
}

function shipOf(world: World, connectionId: number): OwnedGhost {
    return ownedGhostsIn(world).find(ghost => ghost.ownerId === connectionId)!;
}

function positionOf(world: World, entity: Entity): LocalPosition {
    return world.entityManager.getComponent<LocalPosition>(entity, LocalPosition)!;
}

function recordsOf(world: World): readonly GlideRecord[] {
    return world.resources.getOrCreate(GlideLog).records;
}

function tap(rig: ReplicationRig, client: ClientSession, key: Key): void {
    pressKey(client.world, key);
    releaseKey(client.world, key);
    rig.tick();
}

function pushUntilMispredicted(rig: ReplicationRig, client: ClientSession): number {
    const stats = client.world.resources.getOrCreate(NetworkStats), before = stats.mispredictionCount;
    const pusher = rig.server.world.getOrCreateSystem(ShipPusher);
    pusher.pushTick = rig.server.world.time.tickCount + PUSH_DELAY_TICKS;
    pusher.pushUnits = PUSH_UNITS;
    for (let tick = 0; tick < PUSH_WAIT_TICKS && stats.mispredictionCount === before; tick++) rig.tick();
    return stats.mispredictionCount - before;
}

let finishedRun: GliderRun | undefined;

function gliderRun(): GliderRun {
    finishedRun ??= runGlider();
    return finishedRun;
}

function runGlider(): GliderRun {
    const rig = new ReplicationRig(LATENT_CONDITIONS);
    const server = rig.server.world;
    server.resources.insert(pilotInputMap());
    createSystems(server, [ShipSpawner, ShipPusher, GliderFitter, GliderSystem], NetworkRoles.Server);
    const session = rig.addClient(), client = session.world;
    client.resources.insert(pilotInputMap());
    createSystems(client, [GliderFitter, GliderSystem], NetworkRoles.Client);
    let expectedX = 0, expectedY = 0, mispredictions = 0;
    const prints = consoleMessagesDuring("log", () => {
        rig.run(SETTLE_TICKS);
        const start = positionOf(server, shipOf(server, session.client.connectionId).entity);
        expectedX = start.x + RIGHT_TAPS * GLIDE_UNITS_PER_TICK;
        expectedY = start.y + PUSH_UNITS;
        for (let taps = 0; taps < RIGHT_TAPS; taps++) tap(rig, session, Key.D);
        tap(rig, session, Key.Space);
        mispredictions = pushUntilMispredicted(rig, session);
        rig.run(CONVERGE_TICKS);
    });
    return {server, client, prints, mispredictions, expectedX, expectedY};
}

describe("a predicted blueprint graph replayed by client prediction", () => {
    test("the forced misprediction makes the client replay ticks the graph already ran", () => {
        const run = gliderRun(), serverRecords = recordsOf(run.server), clientRecords = recordsOf(run.client);
        expect(run.mispredictions > 0).toBe(true);
        expect(clientRecords.some(record => record.isResimulating)).toBe(true);
        expect(serverRecords.some(record => record.isResimulating)).toBe(false);
    });

    test("Print runs once per predicted tick on each world and never while a tick is replayed", () => {
        const run = gliderRun(), serverRecords = recordsOf(run.server), clientRecords = recordsOf(run.client);
        const firstRuns = [...serverRecords, ...clientRecords].filter(record => !record.isResimulating).length;
        expect(run.prints.filter(text => text === GLIDE_TEXT).length).toBe(firstRuns);
        expect(firstRuns < serverRecords.length + clientRecords.length).toBe(true);
    });

    test("Random Number and Random Integer give the server and every client run of a tick the same values", () => {
        const serverRecords = recordsOf(gliderRun().server), clientRecords = recordsOf(gliderRun().client);
        const serverByTick = new Map(serverRecords.map(record => [record.tick, record]));
        const compared = clientRecords.filter(record => serverByTick.has(record.tick));
        expect(compared.length > MIN_COMPARED_TICKS).toBe(true);
        for (const record of compared) expect([record.tick, record.roll, record.die]).toEqual([record.tick, serverByTick.get(record.tick)!.roll, serverByTick.get(record.tick)!.die]);
        expect(serverRecords.every(record => record.roll >= ROLL_MIN && record.roll < ROLL_MAX && DIE_FACES.includes(record.die))).toBe(true);
        expect(new Set(serverRecords.map(record => record.die)).size).toBe(DIE_FACES.length);
    });

    test("Spawn Prefab gives one ghost on each world: the client's predicted spawn is adopted, not replayed or doubled", () => {
        const run = gliderRun();
        const serverBullets = bulletsIn(run.server), clientBullets = bulletsIn(run.client);
        expect([serverBullets.length, clientBullets.length]).toEqual([ONE_BULLET, ONE_BULLET]);
        expect([clientBullets[0].id, clientBullets[0].isPredicted, clientBullets[0].isInterpolated]).toEqual([serverBullets[0].id, true, false]);
        expect(serverBullets[0].x).toBe(run.expectedX);
        expect(run.client.resources.getOrCreate(NetworkStats).predictedSpawnMissCount).toBe(NO_MISSES);
    });

    test("the ship ends where Action Input Axis and the server's push put it, on the server and on the client", () => {
        const run = gliderRun();
        const connectionId = ownedGhostsIn(run.server)[0].ownerId;
        const serverShip = positionOf(run.server, shipOf(run.server, connectionId).entity);
        const clientShip = positionOf(run.client, shipOf(run.client, connectionId).entity);
        expect([serverShip.x, serverShip.y]).toEqual([run.expectedX, run.expectedY]);
        expect([clientShip.x, clientShip.y]).toEqual([run.expectedX, run.expectedY]);
    });
});
