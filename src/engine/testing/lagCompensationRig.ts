import {BeforeTranslationSystemGroup, createSystems, ENTITIES_INCLUDING_DISABLED, NetworkRoles, System} from "../core";
import type {Entity, World} from "../core";
import type {SystemCtor} from "../core/system";
import {ClientGhosts} from "../network/clientGhosts";
import {ClientInputCommands, NO_PREDICTED_TICK} from "../network/clientInputCommands";
import {GhostOwner, NO_GHOST_OWNER} from "../network/ghostOwner";
import {GhostTeleport} from "../network/ghostTeleport";
import {NO_VIEW_TICK} from "../network/inputCommandCodec";
import {LagCompensated} from "../network/lagCompensated";
import {extrapolatedViewTick, isUnsentPredictedTick, lagCompensatedPositionOf} from "../network/lagCompensation";
import {LagCompensatedPosition} from "../network/lagCompensatedPosition";
import {LAG_COMPENSATION_SYSTEMS} from "../network/lagCompensationHistorySystem";
import {NetworkClient} from "../network/networkClient";
import {NetworkId, NO_NETWORK_ID} from "../network/networkId";
import {NetworkServer} from "../network/networkServer";
import {PredictedSimulationGroup} from "../network/predictedSimulationGroup";
import {PredictionTick} from "../network/predictionTick";
import type {DeepReadonly} from "../util/tokenUtils";
import {LocalPosition} from "../translation/localPosition";
import type {MemoryNetworkConditions} from "./memoryNetwork";
import {PredictionRig} from "./predictionRig";
import type {PredictingClient} from "./predictionRig";
import {TARGET_PREFAB_PATH} from "./replicationPrefabs";
import {spawnPrefab} from "./replicationRig";

export const TARGET_RADIUS_UNITS = 20;
export const TARGET_RADIANS_PER_TICK = 0.07;
export const TARGET_ZIGZAG_PERIOD_TICKS = 26;
export const TARGET_ZIGZAG_UNITS_PER_TICK = 0.75;
export const TARGET_TELEPORT_PERIOD_TICKS = 110;
export const TARGET_TELEPORT_UNITS = 60;
export const NO_SCHEDULED_TICK = -1;

export interface TargetPosition {
    readonly x: number;
    readonly y: number;
    readonly z: number;
    readonly teleports: number;
}

export interface LagCompensatedLookup {
    readonly tick: number;
    readonly worldTick: number;
    readonly isResimulating: boolean;
    readonly ghostId: number;
    readonly viewTick: number;
    readonly seen: boolean;
    readonly x: number;
    readonly y: number;
    readonly z: number;
    readonly currentX: number;
    readonly currentY: number;
    readonly currentZ: number;
    readonly ownerId: number;
}

export interface LagCompensatingClient extends PredictingClient {
    readonly lookups: LagCompensatedLog;
}

interface TargetRow {
    readonly position: LocalPosition;
    readonly teleport: GhostTeleport;
    readonly owner: GhostOwner;
}

interface LookupRow {
    readonly entity: Entity;
    readonly position: DeepReadonly<LocalPosition>;
    readonly owner: DeepReadonly<GhostOwner>;
    readonly id: DeepReadonly<NetworkId> | undefined;
}

const TARGET_ROWS = {write: {position: LocalPosition, teleport: GhostTeleport, owner: GhostOwner}};
const LOOKUP_ROWS = {read: {position: LocalPosition, owner: GhostOwner}, optional: {id: NetworkId}};
const FIRST_CONNECTION = 0;
const TELEPORT_SIDES = 2;
const PERIOD_HALVES = 2;

export function targetPositionAt(tick: number): TargetPosition {
    const teleports = Math.floor(tick / TARGET_TELEPORT_PERIOD_TICKS), angle = tick * TARGET_RADIANS_PER_TICK;
    const phase = tick % TARGET_ZIGZAG_PERIOD_TICKS, halfPeriod = TARGET_ZIGZAG_PERIOD_TICKS / PERIOD_HALVES;
    return {
        x: TARGET_RADIUS_UNITS * Math.cos(angle) + (teleports % TELEPORT_SIDES) * TARGET_TELEPORT_UNITS,
        y: (phase < halfPeriod ? phase : TARGET_ZIGZAG_PERIOD_TICKS - phase) * TARGET_ZIGZAG_UNITS_PER_TICK,
        z: TARGET_RADIUS_UNITS * Math.sin(angle),
        teleports,
    };
}

export class TargetMover extends System {
    public secondTargetTick = NO_SCHEDULED_TICK;
    public ownerChangeTick = NO_SCHEDULED_TICK;
    public changedOwnerId = NO_GHOST_OWNER;
    private readonly targets = this.createEntityQuery([LagCompensated, LocalPosition, GhostTeleport, GhostOwner]);
    private isSpawned = false;
    private place: TargetPosition = targetPositionAt(NO_PREDICTED_TICK);
    private ownerId = NO_GHOST_OWNER;

    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    public override updateBefore(): readonly SystemCtor<System>[] {
        return [PredictedSimulationGroup];
    }

    public onUpdate(): void {
        const tick = this.world.time.tickCount;
        if (!this.isSpawned || tick === this.secondTargetTick) spawnPrefab(this.world, TARGET_PREFAB_PATH);
        this.isSpawned = true;
        if (tick === this.ownerChangeTick) this.ownerId = this.changedOwnerId;
        this.place = targetPositionAt(tick);
        this.targets.stream(TARGET_ROWS).consume(this.move);
    }

    private readonly move = ({position, teleport, owner}: TargetRow): void => {
        const place = this.place;
        position.x = place.x;
        position.y = place.y;
        position.z = place.z;
        teleport.count = place.teleports;
        if (owner.connectionId !== this.ownerId) owner.connectionId = this.ownerId;
    };
}

export class LagCompensatedLog extends System {
    public viewerConnectionId = NO_GHOST_OWNER;
    public readonly lookups: LagCompensatedLookup[] = [];
    private readonly targets = this.createEntityQuery([LagCompensated, LocalPosition, GhostOwner]);
    private readonly out = new LagCompensatedPosition();
    private tick = NO_PREDICTED_TICK;
    private isResimulating = false;
    private viewTick = NO_VIEW_TICK;

    protected override systemGroup() {
        return PredictedSimulationGroup;
    }

    public onUpdate(): void {
        const prediction = this.world.resources.get(PredictionTick);
        this.tick = prediction.tick;
        this.isResimulating = prediction.isResimulating;
        this.chooseViewer();
        this.viewTick = this.viewTickOf(prediction.tick);
        this.targets.stream(LOOKUP_ROWS, ENTITIES_INCLUDING_DISABLED).consume(this.look);
    }

    private chooseViewer(): void {
        const resources = this.world.resources, client = resources.tryGet(NetworkClient), server = resources.tryGet(NetworkServer);
        if (client !== undefined) this.viewerConnectionId = client.connectionId;
        else if (server !== undefined && this.viewerConnectionId === NO_GHOST_OWNER && server.connections.length > FIRST_CONNECTION) this.viewerConnectionId = server.connections[FIRST_CONNECTION].id;
    }

    private viewTickOf(tick: number): number {
        const resources = this.world.resources, server = resources.tryGet(NetworkServer);
        if (server !== undefined) {
            const inputs = server.connectionWithId(this.viewerConnectionId)?.inputs;
            return inputs === undefined ? NO_VIEW_TICK : extrapolatedViewTick(inputs.appliedViewTick, inputs.appliedInputTick, tick);
        }
        const commands = resources.tryGet(ClientInputCommands), ghosts = resources.tryGet(ClientGhosts);
        if (commands === undefined || ghosts === undefined) return NO_VIEW_TICK;
        if (isUnsentPredictedTick(commands, tick)) return ghosts.viewTick;
        const sentTick = commands.sentInputTickAtOrBefore(tick);
        return sentTick === NO_PREDICTED_TICK ? NO_VIEW_TICK : extrapolatedViewTick(commands.sentViewTickAt(sentTick), sentTick, tick);
    }

    private readonly look = ({entity, position, owner, id}: LookupRow): void => {
        const out = this.out;
        const seen = lagCompensatedPositionOf(this.world, this.viewerConnectionId, entity, out);
        this.lookups.push({
            tick: this.tick,
            worldTick: this.world.time.tickCount,
            isResimulating: this.isResimulating,
            ghostId: id?.id ?? NO_NETWORK_ID,
            viewTick: this.viewTick,
            seen,
            x: out.x,
            y: out.y,
            z: out.z,
            currentX: position.x,
            currentY: position.y,
            currentZ: position.z,
            ownerId: owner.connectionId,
        });
    };
}

export class LagCompensationRig {
    public readonly prediction: PredictionRig;
    public readonly serverLookups: LagCompensatedLog;
    public readonly mover: TargetMover;

    public constructor(conditions?: MemoryNetworkConditions) {
        this.prediction = new PredictionRig(conditions);
        const server = this.prediction.serverWorld;
        createSystems(server, [TargetMover, LagCompensatedLog, ...LAG_COMPENSATION_SYSTEMS], NetworkRoles.Server);
        this.serverLookups = server.getOrCreateSystem(LagCompensatedLog);
        this.mover = server.getOrCreateSystem(TargetMover);
    }

    public get serverWorld(): World {
        return this.prediction.serverWorld;
    }

    public get serverTick(): number {
        return this.prediction.serverTick;
    }

    public set conditions(conditions: MemoryNetworkConditions) {
        this.prediction.rig.sessions.network.conditions = conditions;
    }

    public addClient(): LagCompensatingClient {
        const client = this.prediction.addClient(), world = client.session.world;
        createSystems(world, [LagCompensatedLog], NetworkRoles.Client);
        return {...client, lookups: world.getOrCreateSystem(LagCompensatedLog)};
    }

    public tick(): void {
        this.prediction.tick();
    }

    public run(ticks: number): void {
        this.prediction.run(ticks);
    }
}
