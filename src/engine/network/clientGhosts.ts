import {NULL_ENTITY} from "../core/entity";
import type {Entity} from "../core/entity";
import type {EntityCommandBuffer} from "../core/entityCommandBuffer";
import {Resource} from "../core/resource";
import {GhostSamples} from "./ghostSamples";
import type {SampleBracket} from "./ghostSamples";
import {NO_NETWORK_CONNECTION_ID} from "./networkConnection";
import {MalformedNetworkMessageError} from "./networkMessages";
import type {ReplicationLayout} from "./replicationLayout";

export const NO_DESPAWN_TICK = Number.POSITIVE_INFINITY;
export const NO_SAMPLED_TICK = Number.NaN;

const NO_ENTITIES: readonly Entity[] = [];
const ENABLED = true;
const NO_BLEND = 0;
const CLOCK_TICKS_PER_UPDATE = 1;
const NO_STATE_TICK = -1;
const NO_COMPONENTS = 0;
const CARRIED = 1;
const NOT_CARRIED = 0;

export class ClientGhost implements SampleBracket {
    public samples: GhostSamples | undefined;
    public despawnTick = NO_DESPAWN_TICK;
    public enabled = false;
    public olderSample = 0;
    public newerSample = 0;
    public blend = NO_BLEND;
    public readonly wire: Float64Array;
    public readonly carried: Uint8Array;
    private _componentCount = NO_COMPONENTS;
    private stateTick = NO_STATE_TICK;

    public constructor(
        public readonly id: number,
        public readonly prefabPath: string,
        public readonly spawnTick: number,
        public readonly root: Entity,
        public readonly entities: readonly Entity[],
        public readonly enabledEntities: readonly Entity[],
        layout: ReplicationLayout,
    ) {
        this.wire = new Float64Array(layout.slotCount);
        this.carried = new Uint8Array(layout.components.length);
    }

    public get isSpawned(): boolean {
        return this.root !== NULL_ENTITY;
    }

    public get componentCount(): number {
        return this._componentCount;
    }

    public carries(componentIndex: number): boolean {
        return this.carried[componentIndex] !== NOT_CARRIED;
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
}

export function unspawnedGhost(id: number, prefabPath: string, spawnTick: number, layout: ReplicationLayout): ClientGhost {
    return new ClientGhost(id, prefabPath, spawnTick, NULL_ENTITY, NO_ENTITIES, NO_ENTITIES, layout);
}

export class ClientGhosts extends Resource {
    private _connectionId = NO_NETWORK_CONNECTION_ID;
    private readonly prefabPaths: string[] = [];
    private readonly ghostsById = new Map<number, ClientGhost>();
    private readonly _ghosts: ClientGhost[] = [];
    private readonly unspawnablePrefabPaths = new Set<string>();
    private _hasServerTick = false;
    private _newestServerTick = 0;
    private _clockRunning = false;
    private _clockTick = 0;

    public get connectionId(): number {
        return this._connectionId;
    }

    public get ghosts(): readonly ClientGhost[] {
        return this._ghosts;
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
        const ghosts = this._ghosts;
        for (let i = 0; i < ghosts.length; i++) ghosts[i].destroy(commands);
        ghosts.length = 0;
        this.ghostsById.clear();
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
        const clockTick = this._clockTick, ghosts = this._ghosts;
        let kept = 0;
        for (let i = 0; i < ghosts.length; i++) {
            const ghost = ghosts[i];
            if (clockTick > ghost.despawnTick) {
                ghost.destroy(commands);
                if (this.ghostsById.get(ghost.id) === ghost) this.ghostsById.delete(ghost.id);
                continue;
            }
            ghosts[kept++] = ghost;
            if (!ghost.enabled && clockTick >= ghost.spawnTick) ghost.enable(commands);
            ghost.samples?.bracket(clockTick, ghost);
        }
        ghosts.length = kept;
    }
}
