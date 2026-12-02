import {NULL_ENTITY} from "../core/entity";
import type {Entity} from "../core/entity";
import type {EntityCommandBuffer} from "../core/entityCommandBuffer";
import {NO_GHOST_SPAWN_ORDINAL} from "./ghost";
import {NO_GHOST_OWNER} from "./ghostOwner";
import {GhostPrediction} from "./ghostPrediction";
import {GhostSamples} from "./ghostSamples";
import type {SampleBracket} from "./ghostSamples";
import {InterpolatedGhost} from "./interpolatedGhost";
import {MalformedNetworkMessageError} from "./networkMessages";
import {PredictedGhost} from "./predictedGhost";
import type {ReplicatedComponentLayout, ReplicationLayout} from "./replicationLayout";

export const NO_DESPAWN_TICK = Number.POSITIVE_INFINITY;
export const NO_SAMPLED_TICK = Number.NaN;

export const ClientGhostMode = {
    Unsettled: 0,
    Interpolated: 1,
    Predicted: 2,
} as const;

export type ClientGhostMode = typeof ClientGhostMode[keyof typeof ClientGhostMode];

const NO_ENTITIES: readonly Entity[] = [];
const ENABLED = true;
const NO_BLEND = 0;
const NO_STATE_TICK = -1;
const NO_COMPONENTS = 0;
const CARRIED = 1;
const NOT_CARRIED = 0;
const NOT_OWNER_PREDICTED = false;
const CONNECTION_ID_FIELD = 0;

export class ClientGhost implements SampleBracket {
    public samples: GhostSamples | undefined;
    public despawnTick = NO_DESPAWN_TICK;
    public enabled = false;
    public olderSample = 0;
    public newerSample = 0;
    public blend = NO_BLEND;
    public prediction: GhostPrediction | undefined;
    public readonly wire: Float64Array;
    public readonly carried: Uint8Array;
    public isAwaitingSpawnRecord = false;
    private _id: number;
    private _mode: ClientGhostMode = ClientGhostMode.Unsettled;
    private _componentCount = NO_COMPONENTS;
    private stateTick = NO_STATE_TICK;
    private _spawnOrdinal = NO_GHOST_SPAWN_ORDINAL;
    private _isPendingSpawn = false;

    public constructor(
        id: number,
        public readonly prefabPath: string,
        public readonly spawnTick: number,
        public readonly root: Entity,
        public readonly entities: readonly Entity[],
        public readonly enabledEntities: readonly Entity[],
        public readonly isOwnerPredicted: boolean,
        layout: ReplicationLayout,
    ) {
        this._id = id;
        this.wire = new Float64Array(layout.slotCount);
        this.carried = new Uint8Array(layout.components.length);
    }

    public get id(): number {
        return this._id;
    }

    public get spawnOrdinal(): number {
        return this._spawnOrdinal;
    }

    public get isPendingSpawn(): boolean {
        return this._isPendingSpawn;
    }

    public get isSpawned(): boolean {
        return this.root !== NULL_ENTITY;
    }

    public get mode(): ClientGhostMode {
        return this._mode;
    }

    public get isPredicted(): boolean {
        return this._mode === ClientGhostMode.Predicted;
    }

    public get componentCount(): number {
        return this._componentCount;
    }

    public carries(componentIndex: number): boolean {
        return this.carried[componentIndex] !== NOT_CARRIED;
    }

    public ownerOf(owner: ReplicatedComponentLayout | undefined): number {
        if (owner === undefined || !this.carries(owner.index)) return NO_GHOST_OWNER;
        return this.wire[owner.slotOffset + owner.fields[CONNECTION_ID_FIELD].slotOffset];
    }

    public beginState(serverTick: number): void {
        if (this.stateTick === serverTick) throw new MalformedNetworkMessageError(`a Snapshot at server tick ${serverTick} carries two states for ghost ${this.id}`);
        this.stateTick = serverTick;
    }

    public clearComponents(): void {
        this.carried.fill(NOT_CARRIED);
        this._componentCount = NO_COMPONENTS;
    }

    public carry(componentIndex: number): void {
        this.carried[componentIndex] = CARRIED;
        this._componentCount++;
    }

    public get sampledTick(): number {
        const samples = this.samples;
        if (samples === undefined) return NO_SAMPLED_TICK;
        const ticks = samples.ticks, olderTick = ticks[this.olderSample];
        return olderTick + (ticks[this.newerSample] - olderTick) * this.blend;
    }

    public destroy(commands: EntityCommandBuffer): void {
        const entities = this.entities;
        for (let i = 0; i < entities.length; i++) commands.destroyEntity(entities[i]);
    }

    public enable(commands: EntityCommandBuffer): void {
        const entities = this.enabledEntities;
        for (let i = 0; i < entities.length; i++) commands.setEnabledState(entities[i], ENABLED);
        this.enabled = true;
    }

    public interpolate(commands: EntityCommandBuffer): void {
        if (this._mode === ClientGhostMode.Interpolated) return;
        if (this._mode === ClientGhostMode.Predicted) commands.removeComponent(this.root, PredictedGhost);
        commands.addComponent(this.root, new InterpolatedGhost());
        this._mode = ClientGhostMode.Interpolated;
        this.prediction = undefined;
    }

    public startPredictedSpawn(spawnOrdinal: number, layout: ReplicationLayout): void {
        this._mode = ClientGhostMode.Predicted;
        this.prediction = new GhostPrediction(layout);
        this.enabled = true;
        this._spawnOrdinal = spawnOrdinal;
        this._isPendingSpawn = true;
        this.isAwaitingSpawnRecord = true;
    }

    public matchesPredictedSpawn(prefabPath: string, spawnTick: number, spawnOrdinal: number): boolean {
        return this._isPendingSpawn && this.spawnTick === spawnTick && this._spawnOrdinal === spawnOrdinal && this.prefabPath === prefabPath;
    }

    public adopt(id: number): void {
        this._id = id;
        this._isPendingSpawn = false;
        this.isAwaitingSpawnRecord = false;
    }

    public predict(commands: EntityCommandBuffer, layout: ReplicationLayout): void {
        if (this._mode === ClientGhostMode.Predicted) return;
        if (this._mode === ClientGhostMode.Interpolated) commands.removeComponent(this.root, InterpolatedGhost);
        commands.addComponent(this.root, new PredictedGhost());
        if (!this.enabled) this.enable(commands);
        this._mode = ClientGhostMode.Predicted;
        this.prediction = new GhostPrediction(layout);
    }
}

export function unspawnedGhost(id: number, prefabPath: string, spawnTick: number, layout: ReplicationLayout): ClientGhost {
    return new ClientGhost(id, prefabPath, spawnTick, NULL_ENTITY, NO_ENTITIES, NO_ENTITIES, NOT_OWNER_PREDICTED, layout);
}
