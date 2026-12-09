import {describe, expect, test} from "../testing/harness";
import {ENTITIES_INCLUDING_DISABLED, EntityQuery, World} from "../core";
import type {Entity} from "../core";
import {ActionInput} from "./actionInput";
import {CATCH_UP_TICKS_ADVANCED} from "./clientInputCommands";
import {GhostOwner, NO_GHOST_OWNER} from "./ghostOwner";
import {NO_VIEW_TICK} from "./inputCommandCodec";
import {LagCompensated} from "./lagCompensated";
import {lagCompensatedPositionOf} from "./lagCompensation";
import {LagCompensatedPosition} from "./lagCompensatedPosition";
import {NetworkId} from "./networkId";
import {DEFAULT_POSITION_QUANTIZE_STEP} from "./networkSettings";
import {NetworkStats} from "./networkStats";
import {ticksPerSnapshotOf} from "./snapshotCadence";
import {LagCompensationRig, targetPositionAt} from "../testing/lagCompensationRig";
import type {LagCompensatedLookup, LagCompensatingClient, TargetPosition} from "../testing/lagCompensationRig";
import type {MemoryNetworkConditions} from "../testing/memoryNetwork";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {LocalPosition} from "../translation/localPosition";

const ONE_WAY_LATENCY_MS = 40;
const JITTER_MS = 8;
const CONDITIONS: MemoryNetworkConditions = {oneWayLatencyMs: ONE_WAY_LATENCY_MS, jitterMs: JITTER_MS, lossFraction: 0, retransmitDelayMs: 0};
const SETTLE_TICKS = 300;
const SECOND_TARGET_DELAY_TICKS = 40;
const PUSH_DELAY_TICKS = 30;
const PUSH_UNITS = 2;
const AFTER_PUSH_TICKS = 150;
const RAMP_STEPS = 60;
const RAMP_STEP_MS = 1;
const RAMP_STEP_TICKS = 10;
const AFTER_RAMP_TICKS = 300;
const OWNER_CHANGE_DELAY_TICKS = 10;
const OWNED_TICKS = 200;
const SHIPLESS_TICKS = 200;
const FROM_THE_START = 0;
const MIN_COMPENSATED_LOOKUPS = 1000;
const NONE = 0;
const NO_BLEND = 0;
const NO_LATE_INPUTS = 0;
const BOT_OWNER_ID = -2;
const GHOST_ID = 5;
const OFFLINE_X = 1.5;
const OFFLINE_Y = -2;
const OFFLINE_Z = 4.25;

interface Place {
    readonly x: number;
    readonly y: number;
    readonly z: number;
}

function f32PlaceAt(tick: number): TargetPosition {
    const place = targetPositionAt(tick);
    return {x: Math.fround(place.x), y: Math.fround(place.y), z: Math.fround(place.z), teleports: place.teleports};
}

function lerp(older: number, newer: number, blend: number): number {
    return older + (newer - older) * blend;
}

function snapshotPathAt(viewTick: number, ticksPerSnapshot: number): Place {
    const olderTick = Math.floor(viewTick / ticksPerSnapshot) * ticksPerSnapshot, blend = (viewTick - olderTick) / ticksPerSnapshot;
    const older = f32PlaceAt(olderTick), newer = f32PlaceAt(olderTick + ticksPerSnapshot);
    if (blend === NO_BLEND || older.teleports !== newer.teleports) return older;
    return {x: lerp(older.x, newer.x, blend), y: lerp(older.y, newer.y, blend), z: lerp(older.z, newer.z, blend)};
}

function straddlesTeleport(viewTick: number, ticksPerSnapshot: number): boolean {
    const olderTick = Math.floor(viewTick / ticksPerSnapshot) * ticksPerSnapshot;
    return olderTick !== viewTick && f32PlaceAt(olderTick).teleports !== f32PlaceAt(olderTick + ticksPerSnapshot).teleports;
}

function withinQuantizeStep(a: Place, b: Place): boolean {
    const step = DEFAULT_POSITION_QUANTIZE_STEP;
    return Math.abs(a.x - b.x) <= step && Math.abs(a.y - b.y) <= step && Math.abs(a.z - b.z) <= step;
}

function isAtCurrentPosition(lookup: LagCompensatedLookup): boolean {
    return lookup.x === lookup.currentX && lookup.y === lookup.currentY && lookup.z === lookup.currentZ;
}

function lookupKey(tick: number, ghostId: number): string {
    return `${tick}:${ghostId}`;
}

function catchUpWorldTicksOf(client: LagCompensatingClient): Set<number> {
    return new Set(client.advances.records.filter(record => record.ticksAdvanced === CATCH_UP_TICKS_ADVANCED).map(record => record.worldTick));
}

function entitiesWith(world: World, type: typeof LagCompensated | typeof ActionInput): Entity[] {
    const entities: Entity[] = [];
    const query = new EntityQuery(world, [type]);
    query.stream({}, ENTITIES_INCLUDING_DISABLED).consume(({entity}) => {
        entities.push(entity);
    });
    query.dispose();
    return entities;
}

function rampLatency(rig: LagCompensationRig): void {
    for (let step = 1; step <= RAMP_STEPS; step++) {
        rig.conditions = {...CONDITIONS, oneWayLatencyMs: ONE_WAY_LATENCY_MS + step * RAMP_STEP_MS};
        rig.run(RAMP_STEP_TICKS);
    }
    rig.conditions = CONDITIONS;
}

interface Comparison {
    readonly disagreements: string[];
    compensated: number;
    resimulated: number;
    caughtUp: number;
    acrossTeleports: number;
    unseen: number;
    displaced: number;
}

function compareLookups(rig: LagCompensationRig, client: LagCompensatingClient, fromWorldTick: number): Comparison {
    const ticksPerSnapshot = ticksPerSnapshotOf(rig.serverWorld), catchUpWorldTicks = catchUpWorldTicksOf(client);
    const served = new Map<string, LagCompensatedLookup>();
    for (const lookup of rig.serverLookups.lookups) served.set(lookupKey(lookup.tick, lookup.ghostId), lookup);
    const comparison: Comparison = {disagreements: [], compensated: NONE, resimulated: NONE, caughtUp: NONE, acrossTeleports: NONE, unseen: NONE, displaced: NONE};
    const disagreements = comparison.disagreements;
    for (const lookup of client.lookups.lookups) {
        const server = served.get(lookupKey(lookup.tick, lookup.ghostId));
        if (server === undefined || lookup.worldTick < fromWorldTick) continue;
        if (lookup.viewTick !== server.viewTick) disagreements.push(`tick ${lookup.tick}: view tick ${lookup.viewTick} on the client, ${server.viewTick} on the server`);
        if (lookup.viewTick === NO_VIEW_TICK || lookup.viewTick !== server.viewTick) continue;
        comparison.compensated++;
        if (lookup.seen !== server.seen || (lookup.seen && !withinQuantizeStep(lookup, server))) {
            disagreements.push(`tick ${lookup.tick} ghost ${lookup.ghostId}: ${JSON.stringify(lookup)} on the client, ${JSON.stringify(server)} on the server`);
        }
        if (server.seen && !withinQuantizeStep(server, snapshotPathAt(server.viewTick, ticksPerSnapshot))) disagreements.push(`tick ${server.tick}: the server's lookup is off the snapshot path`);
        if (lookup.isResimulating) comparison.resimulated++;
        if (!lookup.isResimulating && catchUpWorldTicks.has(lookup.worldTick)) comparison.caughtUp++;
        if (straddlesTeleport(lookup.viewTick, ticksPerSnapshot)) comparison.acrossTeleports++;
        if (!lookup.seen) comparison.unseen++;
        else if (!isAtCurrentPosition(server)) comparison.displaced++;
    }
    return comparison;
}

describe("lag compensation over a 40 ms one-way latency with 8 ms jitter", () => {
    test("every tick both sides simulate reads the same view tick, and every compensated lookup agrees with the server and with the snapshot path, through a misprediction, catch-up ticks, teleports and a target spawned mid-game", () => {
        const rig = new LagCompensationRig(CONDITIONS);
        const client = rig.addClient();
        rig.run(SETTLE_TICKS);
        rig.mover.secondTargetTick = rig.serverTick + SECOND_TARGET_DELAY_TICKS;
        rig.prediction.pusher.pushTick = rig.serverTick + PUSH_DELAY_TICKS;
        rig.prediction.pusher.pushUnits = PUSH_UNITS;
        rig.run(AFTER_PUSH_TICKS);
        rampLatency(rig);
        rig.run(AFTER_RAMP_TICKS);

        const comparison = compareLookups(rig, client, FROM_THE_START);
        expect(comparison.disagreements).toEqual([]);
        expect(rig.prediction.rig.server.server.connections[0].inputs.lateInputCount).toBe(NO_LATE_INPUTS);
        expect(client.session.world.resources.get(NetworkStats).mispredictionCount > NONE).toBe(true);
        expect(comparison.compensated >= MIN_COMPENSATED_LOOKUPS).toBe(true);
        expect([comparison.resimulated, comparison.caughtUp, comparison.acrossTeleports, comparison.unseen].map(count => count > NONE)).toEqual([true, true, true, true]);
        expect(comparison.displaced > comparison.compensated / 2).toBe(true);
    });

    test("a client left without an input entity still sends the view tick its lookups read, so both sides keep agreeing", () => {
        const rig = new LagCompensationRig(CONDITIONS);
        const client = rig.addClient();
        rig.run(SETTLE_TICKS);
        const server = rig.serverWorld, inputs = rig.prediction.rig.server.server.connections[0].inputs;
        for (const ship of entitiesWith(server, ActionInput)) server.entityManager.destroyEntity(ship);
        while (entitiesWith(client.session.world, ActionInput).length > NONE) rig.tick();
        const shiplessFrom = client.session.world.time.tickCount, receivedBefore = inputs.receivedInputCount;
        rig.run(SHIPLESS_TICKS);

        const comparison = compareLookups(rig, client, shiplessFrom);
        expect(comparison.disagreements).toEqual([]);
        expect(comparison.compensated >= SHIPLESS_TICKS / 2).toBe(true);
        expect(inputs.receivedInputCount - receivedBefore >= SHIPLESS_TICKS / 2).toBe(true);
    });

    test("a viewer that owns the entity, a viewer that is no connection, and an entity without LagCompensated all give the current position", () => {
        const rig = new LagCompensationRig(CONDITIONS);
        const client = rig.addClient();
        rig.run(SETTLE_TICKS);
        const viewer = client.session.client.connectionId;
        rig.mover.changedOwnerId = viewer;
        rig.mover.ownerChangeTick = rig.serverTick + OWNER_CHANGE_DELAY_TICKS;
        rig.run(OWNED_TICKS);

        const ownedOnServer = rig.serverLookups.lookups.filter(lookup => lookup.tick > rig.mover.ownerChangeTick);
        const ownedOnClient = client.lookups.lookups.filter(lookup => lookup.ownerId === viewer);
        expect([ownedOnServer.length > NONE, ownedOnClient.length > NONE]).toEqual([true, true]);
        expect(ownedOnServer.every(lookup => lookup.seen && isAtCurrentPosition(lookup))).toBe(true);
        expect(ownedOnClient.every(lookup => lookup.seen && isAtCurrentPosition(lookup))).toBe(true);

        const server = rig.serverWorld, entities = server.entityManager, out = new LagCompensatedPosition();
        const [target] = entitiesWith(server, LagCompensated), [ship] = entitiesWith(server, ActionInput);
        for (const [viewerId, entity] of [[BOT_OWNER_ID, target], [NO_GHOST_OWNER, target], [viewer, ship]] as const) {
            const position = entities.getComponent<LocalPosition>(entity, LocalPosition)!;
            expect(lagCompensatedPositionOf(server, viewerId, entity, out)).toBe(true);
            expect([out.x, out.y, out.z]).toEqual([position.x, position.y, position.z]);
        }
        expect(entities.getComponent<GhostOwner>(target, GhostOwner)!.connectionId).toBe(viewer);
    });
});

describe("lag compensation without a network", () => {
    test("an offline world gets the current position; a destroyed entity or one without LocalPosition was not seen", () => {
        const world = new World({platform: new MemoryPlatform()});
        const entities = world.entityManager, out = new LagCompensatedPosition();
        const target = entities.createEntity("target", [new LagCompensated(), new NetworkId(GHOST_ID), new LocalPosition(OFFLINE_X, OFFLINE_Y, OFFLINE_Z)]);
        const unplaced = entities.createEntity("unplaced", [new LagCompensated(), new NetworkId(GHOST_ID)]);
        expect(lagCompensatedPositionOf(world, GHOST_ID, target, out)).toBe(true);
        expect([out.x, out.y, out.z]).toEqual([OFFLINE_X, OFFLINE_Y, OFFLINE_Z]);
        expect(lagCompensatedPositionOf(world, GHOST_ID, unplaced, out)).toBe(false);
        entities.destroyEntity(target);
        expect(lagCompensatedPositionOf(world, GHOST_ID, target, out)).toBe(false);
    });
});
