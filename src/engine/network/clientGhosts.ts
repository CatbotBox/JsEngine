import {ComponentType} from "../core/componentType";
import {NULL_ENTITY} from "../core/entity";
import type {Entity} from "../core/entity";
import type {EntityCommandBuffer} from "../core/entityCommandBuffer";
import {Resource} from "../core/resource";
import {FIRST_GHOST_SPAWN_ORDINAL, NO_GHOST_SPAWN_ORDINAL} from "./ghost";
import {GhostOwner, NO_GHOST_OWNER} from "./ghostOwner";
import {GhostPrediction} from "./ghostPrediction";
import {GhostSamples} from "./ghostSamples";
import type {SampleBracket} from "./ghostSamples";
import {InterpolatedGhost} from "./interpolatedGhost";
import {NO_NETWORK_CONNECTION_ID} from "./networkConnection";
import {MalformedNetworkMessageError} from "./networkMessages";
import {PredictedGhost} from "./predictedGhost";
import type {ReplicatedComponentLayout, ReplicationLayout} from "./replicationLayout";

export const NO_DESPAWN_TICK = Number.POSITIVE_INFINITY;
export const NO_SAMPLED_TICK = Number.NaN;
export const FIRST_PROVISIONAL_GHOST_ID = -1;
export const PREDICTED_SPAWN_FIRST_SEND_TICKS = 2;
export const PREDICTED_SPAWN_GRACE_TICKS = 2;
export const PREDICTED_SPAWN_MISS_MARGIN_TICKS = PREDICTED_SPAWN_FIRST_SEND_TICKS + PREDICTED_SPAWN_GRACE_TICKS;

export const ClientGhostMode = {
    Unsettled: 0,
    Interpolated: 1,
    Predicted: 2,
} as const;

export type ClientGhostMode = typeof ClientGhostMode[keyof typeof ClientGhostMode];

const NO_ENTITIES: readonly Entity[] = [];
const ENABLED = true;
const NO_BLEND = 0;
const CLOCK_TICKS_PER_UPDATE = 1;
const NO_STATE_TICK = -1;
const NO_COMPONENTS = 0;
const CARRIED = 1;
const NOT_CARRIED = 0;
const NOT_LISTED = -1;
const ONE_GHOST = 1;
const NOT_OWNER_PREDICTED = false;
const OWNER_PREDICTED = true;
const CONNECTION_ID_FIELD = 0;
const NEXT_PROVISIONAL_ID_STEP = 1;
const NEXT_SPAWN_ORDINAL = 1;
const NO_SPAWN_COUNT_TICK = -1;
const NO_MISSES = 0;

export function isProvisionalGhostId(id: number): boolean {
    return id <= FIRST_PROVISIONAL_GHOST_ID;
}

function removeGhost(list: ClientGhost[], ghost: ClientGhost): void {
    const index = list.indexOf(ghost);
    if (index !== NOT_LISTED) list.splice(index, ONE_GHOST);
}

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

export class ClientGhosts extends Resource {
    private _connectionId = NO_NETWORK_CONNECTION_ID;
    private readonly prefabPaths: string[] = [];
    private readonly ghostsById = new Map<number, ClientGhost>();
    private readonly _ghosts: ClientGhost[] = [];
    private readonly ownerPredictedGhosts: ClientGhost[] = [];
    private readonly _predictedGhosts: ClientGhost[] = [];
    private readonly _pendingSpawns: ClientGhost[] = [];
    private readonly spawnCountsByPrefab = new Map<string, number>();
    private readonly unspawnablePrefabPaths = new Set<string>();
    private readonly ghostOwnerType = ComponentType.of(GhostOwner);
    private _hasServerTick = false;
    private _newestServerTick = 0;
    private _clockRunning = false;
    private _clockTick = 0;
    private nextProvisionalId = FIRST_PROVISIONAL_GHOST_ID;
    private spawnCountTick = NO_SPAWN_COUNT_TICK;
    private _predictedSpawnMissCount = NO_MISSES;

    public get connectionId(): number {
        return this._connectionId;
    }

    public get ghosts(): readonly ClientGhost[] {
        return this._ghosts;
    }

    public get predictedGhosts(): readonly ClientGhost[] {
        return this._predictedGhosts;
    }

    public get pendingSpawns(): readonly ClientGhost[] {
        return this._pendingSpawns;
    }

    public get predictedSpawnMissCount(): number {
        return this._predictedSpawnMissCount;
    }

    public get ghostCount(): number {
        return this._ghosts.length;
    }

    public get prefabCount(): number {
        return this.prefabPaths.length;
    }

    public get hasServerTick(): boolean {
        return this._hasServerTick;
    }

    public get newestServerTick(): number {
        return this._newestServerTick;
    }

    public get isClockRunning(): boolean {
        return this._clockRunning;
    }

    public get clockTick(): number {
        return this._clockTick;
    }

    public ghostWithId(id: number): ClientGhost | undefined {
        return this.ghostsById.get(id);
    }

    public prefabPathAt(index: number): string | undefined {
        return this.prefabPaths[index];
    }

    public reset(commands: EntityCommandBuffer, connectionId: number): void {
        const ghosts = this._ghosts, pending = this._pendingSpawns;
        for (let i = 0; i < ghosts.length; i++) ghosts[i].destroy(commands);
        for (let i = 0; i < pending.length; i++) pending[i].destroy(commands);
        ghosts.length = 0;
        pending.length = 0;
        this.ghostsById.clear();
        this.ownerPredictedGhosts.length = 0;
        this._predictedGhosts.length = 0;
        this.spawnCountsByPrefab.clear();
        this.spawnCountTick = NO_SPAWN_COUNT_TICK;
        this.nextProvisionalId = FIRST_PROVISIONAL_GHOST_ID;
        this._predictedSpawnMissCount = NO_MISSES;
        this.prefabPaths.length = 0;
        this.unspawnablePrefabPaths.clear();
        this._connectionId = connectionId;
        this._hasServerTick = false;
        this._newestServerTick = 0;
        this._clockRunning = false;
        this._clockTick = 0;
    }

    public requireLaterServerTick(serverTick: number): void {
        if (this._hasServerTick && serverTick <= this._newestServerTick) {
            throw new MalformedNetworkMessageError(`a Snapshot is for server tick ${serverTick}, not after the previous snapshot's tick ${this._newestServerTick}`);
        }
    }

    public recordNewestServerTick(serverTick: number): void {
        this._hasServerTick = true;
        this._newestServerTick = serverTick;
    }

    public definePrefab(index: number, path: string, serverTick: number): void {
        if (index !== this.prefabPaths.length) {
            throw new MalformedNetworkMessageError(`a Snapshot at server tick ${serverTick} defines prefab index ${index}, but the next free index is ${this.prefabPaths.length}`);
        }
        this.prefabPaths.push(path);
    }

    public requirePrefabPath(index: number, serverTick: number): string {
        const path = this.prefabPaths[index];
        if (path === undefined) throw new MalformedNetworkMessageError(`a Snapshot at server tick ${serverTick} spawns from prefab index ${index}, which it never defined`);
        return path;
    }

    public requireUnknownGhost(id: number, serverTick: number): void {
        const known = this.ghostsById.get(id);
        if (known !== undefined && known.despawnTick === NO_DESPAWN_TICK) {
            throw new MalformedNetworkMessageError(`a Snapshot at server tick ${serverTick} spawns ghost ${id}, which this client already has`);
        }
    }

    public requireGhost(id: number, serverTick: number): ClientGhost {
        const ghost = this.ghostsById.get(id);
        if (ghost === undefined) throw new MalformedNetworkMessageError(`a Snapshot at server tick ${serverTick} names ghost ${id}, which this client does not have`);
        return ghost;
    }

    public markDespawned(id: number, serverTick: number): void {
        const ghost = this.requireGhost(id, serverTick);
        if (ghost.despawnTick !== NO_DESPAWN_TICK) throw new MalformedNetworkMessageError(`a Snapshot at server tick ${serverTick} despawns ghost ${id} a second time`);
        ghost.despawnTick = serverTick;
    }

    public add(ghost: ClientGhost): void {
        this.ghostsById.set(ghost.id, ghost);
        this._ghosts.push(ghost);
        if (ghost.isOwnerPredicted && ghost.isSpawned) this.ownerPredictedGhosts.push(ghost);
    }

    public addPredictedSpawn(
        prefabPath: string,
        spawnTick: number,
        root: Entity,
        entities: readonly Entity[],
        enabledEntities: readonly Entity[],
        layout: ReplicationLayout,
    ): ClientGhost {
        const id = this.nextProvisionalId;
        this.nextProvisionalId -= NEXT_PROVISIONAL_ID_STEP;
        const ghost = new ClientGhost(id, prefabPath, spawnTick, root, entities, enabledEntities, OWNER_PREDICTED, layout);
        ghost.startPredictedSpawn(this.nextSpawnOrdinal(prefabPath, spawnTick), layout);
        this.ghostsById.set(id, ghost);
        this._pendingSpawns.push(ghost);
        this._predictedGhosts.push(ghost);
        return ghost;
    }

    public adoptPredictedSpawn(prefabPath: string, spawnTick: number, spawnOrdinal: number, id: number): ClientGhost | undefined {
        const pending = this._pendingSpawns;
        for (let i = 0; i < pending.length; i++) {
            const ghost = pending[i];
            if (!ghost.matchesPredictedSpawn(prefabPath, spawnTick, spawnOrdinal)) continue;
            pending.splice(i, ONE_GHOST);
            this.ghostsById.delete(ghost.id);
            ghost.adopt(id);
            this.ghostsById.set(id, ghost);
            this._ghosts.push(ghost);
            this.ownerPredictedGhosts.push(ghost);
            return ghost;
        }
        return undefined;
    }

    public expirePredictedSpawns(commands: EntityCommandBuffer): void {
        const pending = this._pendingSpawns, newestTick = this._newestServerTick;
        if (pending.length === 0 || !this._hasServerTick) return;
        let kept = 0;
        for (let i = 0; i < pending.length; i++) {
            const ghost = pending[i];
            if (newestTick - ghost.spawnTick <= PREDICTED_SPAWN_MISS_MARGIN_TICKS) {
                pending[kept++] = ghost;
                continue;
            }
            ghost.destroy(commands);
            this.ghostsById.delete(ghost.id);
            removeGhost(this._predictedGhosts, ghost);
            this._predictedSpawnMissCount++;
        }
        pending.length = kept;
    }

    private nextSpawnOrdinal(prefabPath: string, spawnTick: number): number {
        if (spawnTick !== this.spawnCountTick) {
            this.spawnCountTick = spawnTick;
            this.spawnCountsByPrefab.clear();
        }
        const ordinal = this.spawnCountsByPrefab.get(prefabPath) ?? FIRST_GHOST_SPAWN_ORDINAL;
        this.spawnCountsByPrefab.set(prefabPath, ordinal + NEXT_SPAWN_ORDINAL);
        return ordinal;
    }

    public settleOwnerPredictedModes(layout: ReplicationLayout, commands: EntityCommandBuffer): void {
        const ghosts = this.ownerPredictedGhosts;
        if (ghosts.length === 0) return;
        const owner = layout.componentOf(this.ghostOwnerType), local = this._connectionId;
        for (let i = 0; i < ghosts.length; i++) {
            const ghost = ghosts[i];
            if (ghost.despawnTick !== NO_DESPAWN_TICK) continue;
            const owned = local !== NO_NETWORK_CONNECTION_ID && ghost.ownerOf(owner) === local;
            if (owned && !ghost.isPredicted) {
                ghost.predict(commands, layout);
                this._predictedGhosts.push(ghost);
            } else if (!owned && ghost.mode !== ClientGhostMode.Interpolated) {
                if (ghost.isPredicted) removeGhost(this._predictedGhosts, ghost);
                ghost.interpolate(commands);
            }
        }
    }

    public wasUnspawnableReported(prefabPath: string): boolean {
        return this.unspawnablePrefabPaths.has(prefabPath);
    }

    public markUnspawnableReported(prefabPath: string): void {
        this.unspawnablePrefabPaths.add(prefabPath);
    }

    public advanceClock(targetTick: number, snapThresholdTicks: number, correctionPerTick: number): void {
        const newestTick = this._newestServerTick;
        if (!this._clockRunning) {
            this._clockRunning = true;
            this._clockTick = Math.min(targetTick, newestTick);
            return;
        }
        const clockTick = this._clockTick;
        const advanced = clockTick + CLOCK_TICKS_PER_UPDATE;
        const error = targetTick - advanced;
        const steered = error > snapThresholdTicks ? targetTick : Math.max(clockTick, advanced + error * correctionPerTick);
        this._clockTick = Math.min(steered, newestTick);
    }

    public applyClock(commands: EntityCommandBuffer): void {
        const clockTick = this._clockTick, newestTick = this._newestServerTick, ghosts = this._ghosts;
        let kept = 0;
        for (let i = 0; i < ghosts.length; i++) {
            const ghost = ghosts[i];
            const despawned = ghost.isPredicted ? newestTick >= ghost.despawnTick : clockTick > ghost.despawnTick;
            if (despawned) {
                ghost.destroy(commands);
                this.forget(ghost);
                continue;
            }
            ghosts[kept++] = ghost;
            if (!ghost.enabled && clockTick >= ghost.spawnTick) ghost.enable(commands);
            ghost.samples?.bracket(clockTick, ghost);
        }
        ghosts.length = kept;
    }

    private forget(ghost: ClientGhost): void {
        if (this.ghostsById.get(ghost.id) === ghost) this.ghostsById.delete(ghost.id);
        if (ghost.isOwnerPredicted) removeGhost(this.ownerPredictedGhosts, ghost);
        if (ghost.isPredicted) removeGhost(this._predictedGhosts, ghost);
    }
}
