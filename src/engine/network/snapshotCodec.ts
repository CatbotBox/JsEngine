import type {Component} from "../core/component";
import {NetworkByteReader, NetworkByteWriter} from "./networkBytes";
import {decodeReplicatedComponent, decodeReplicatedComponentSlots, encodeReplicatedComponent} from "./replicatedFieldCodec";
import type {ReplicatedComponentLayout, ReplicationLayout} from "./replicationLayout";

const SnapshotStage = {
    Idle: 0,
    Started: 1,
    PrefabDefinitions: 2,
    DespawnedGhosts: 3,
    SpawnedGhosts: 4,
    GhostStates: 5,
    Finished: 6,
} as const;

type SnapshotStage = typeof SnapshotStage[keyof typeof SnapshotStage];

const STAGE_NAMES: readonly string[] = ["idle", "begin", "prefabDefinitions", "despawnedGhosts", "spawnedGhosts", "ghostStates", "finish"];
const SNAPSHOT_LABEL = "Snapshot";
const NONE_LEFT = 0;
const NO_GHOST_ID = 0;
const NO_PREFAB_INDEX = 0;
const NO_PREFAB_PATH = "";
const NO_SERVER_TICK = 0;

export class SnapshotWriter {
    private readonly writer: NetworkByteWriter;
    private stage: SnapshotStage = SnapshotStage.Idle;
    private itemsLeft = NONE_LEFT;
    private componentsLeft = NONE_LEFT;

    public constructor(initialCapacityBytes?: number) {
        this.writer = new NetworkByteWriter(initialCapacityBytes);
    }

    public get capacity(): number {
        return this.writer.capacity;
    }

    public begin(serverTick: number): void {
        this.writer.reset();
        this.writer.u32(serverTick);
        this.stage = SnapshotStage.Started;
        this.itemsLeft = NONE_LEFT;
        this.componentsLeft = NONE_LEFT;
    }

    public prefabDefinitions(count: number): void {
        this.startSection(SnapshotStage.Started, SnapshotStage.PrefabDefinitions, count);
    }

    public prefabDefinition(prefabIndex: number, path: string): void {
        this.takeItem(SnapshotStage.PrefabDefinitions, "prefabDefinition");
        this.writer.varuint(prefabIndex);
        this.writer.string(path);
    }

    public despawnedGhosts(count: number): void {
        this.startSection(SnapshotStage.PrefabDefinitions, SnapshotStage.DespawnedGhosts, count);
    }

    public despawnedGhost(ghostId: number): void {
        this.takeItem(SnapshotStage.DespawnedGhosts, "despawnedGhost");
        this.writer.varuint(ghostId);
    }

    public spawnedGhosts(count: number): void {
        this.startSection(SnapshotStage.DespawnedGhosts, SnapshotStage.SpawnedGhosts, count);
    }

    public spawnedGhost(ghostId: number, prefabIndex: number): void {
        this.takeItem(SnapshotStage.SpawnedGhosts, "spawnedGhost");
        this.writer.varuint(ghostId);
        this.writer.varuint(prefabIndex);
    }

    public ghostStates(count: number): void {
        this.startSection(SnapshotStage.SpawnedGhosts, SnapshotStage.GhostStates, count);
    }

    public ghostState(ghostId: number, componentCount: number): void {
        this.takeItem(SnapshotStage.GhostStates, "ghostState");
        this.writer.varuint(ghostId);
        this.writer.varuint(componentCount);
        this.componentsLeft = componentCount;
    }

    public componentState(component: ReplicatedComponentLayout, instance: Component): void {
        if (this.stage !== SnapshotStage.GhostStates || this.componentsLeft === NONE_LEFT) throw this.outOfOrder("componentState");
        this.componentsLeft--;
        this.writer.varuint(component.index);
        encodeReplicatedComponent(this.writer, component, instance);
    }

    public finish(): Uint8Array {
        this.requireSectionDone(SnapshotStage.GhostStates, "finish");
        this.stage = SnapshotStage.Finished;
        return this.writer.bytes();
    }

    private startSection(previous: SnapshotStage, next: SnapshotStage, count: number): void {
        this.requireSectionDone(previous, STAGE_NAMES[next]);
        this.writer.varuint(count);
        this.stage = next;
        this.itemsLeft = count;
    }

    private takeItem(stage: SnapshotStage, call: string): void {
        if (this.stage !== stage || this.itemsLeft === NONE_LEFT || this.componentsLeft !== NONE_LEFT) throw this.outOfOrder(call);
        this.itemsLeft--;
    }

    private requireSectionDone(stage: SnapshotStage, call: string): void {
        if (this.stage !== stage || this.itemsLeft !== NONE_LEFT || this.componentsLeft !== NONE_LEFT) throw this.outOfOrder(call);
    }

    private outOfOrder(call: string): Error {
        return new Error(`SnapshotWriter: ${call}() called after ${STAGE_NAMES[this.stage]}() with ${this.itemsLeft} items and ${this.componentsLeft} components still owed`);
    }
}

export class SnapshotReader {
    private readonly reader = new NetworkByteReader(SNAPSHOT_LABEL);
    private _serverTick = NO_SERVER_TICK;
    private _ghostId = NO_GHOST_ID;
    private _prefabIndex = NO_PREFAB_INDEX;
    private _prefabPath = NO_PREFAB_PATH;

    public get serverTick(): number {
        return this._serverTick;
    }

    public get ghostId(): number {
        return this._ghostId;
    }

    public get prefabIndex(): number {
        return this._prefabIndex;
    }

    public get prefabPath(): string {
        return this._prefabPath;
    }

    public begin(body: Uint8Array): number {
        this.reader.reset(body);
        this._serverTick = this.reader.u32();
        return this._serverTick;
    }

    public prefabDefinitionCount(): number {
        return this.reader.varuint();
    }

    public readPrefabDefinition(): void {
        this._prefabIndex = this.reader.varuint();
        this._prefabPath = this.reader.string();
    }

    public despawnedGhostCount(): number {
        return this.reader.varuint();
    }

    public readDespawnedGhost(): number {
        this._ghostId = this.reader.varuint();
        return this._ghostId;
    }

    public spawnedGhostCount(): number {
        return this.reader.varuint();
    }

    public readSpawnedGhost(): void {
        this._ghostId = this.reader.varuint();
        this._prefabIndex = this.reader.varuint();
    }

    public ghostStateCount(): number {
        return this.reader.varuint();
    }

    public readGhostState(): number {
        this._ghostId = this.reader.varuint();
        return this.reader.varuint();
    }

    public readComponentLayout(layout: ReplicationLayout): ReplicatedComponentLayout {
        const index = this.reader.varuint();
        const component = layout.componentAt(index);
        if (component === undefined) throw this.reader.malformed(`names component index ${index}, but the layout has ${layout.components.length} replicated components`);
        return component;
    }

    public readComponent(component: ReplicatedComponentLayout, instance: Component): void {
        decodeReplicatedComponent(this.reader, component, instance);
    }

    public readComponentSlots(component: ReplicatedComponentLayout, slots: Float64Array, offset: number): void {
        decodeReplicatedComponentSlots(this.reader, component, slots, offset);
    }

    public finish(): void {
        this.reader.finish();
    }
}
