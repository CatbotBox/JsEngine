import type {Component} from "../core/component";
import {NetworkByteReader, NetworkByteWriter} from "./networkBytes";
import type {MalformedNetworkMessageError} from "./networkMessages";
import {
    decodeReplicatedComponent,
    decodeReplicatedComponentSlots,
    decodeReplicatedComponentWire,
    decodeReplicatedSlotDelta,
    encodeReplicatedComponent,
    encodeReplicatedComponentWire,
    encodeReplicatedSlotDelta,
} from "./replicatedFieldCodec";
import {replicatedComponentDiffers, replicatedSlotDiffers} from "./replicatedValueDiff";
import type {ReplicatedComponentLayout, ReplicationLayout} from "./replicationLayout";

const SnapshotStage = {
    Idle: 0,
    Started: 1,
    PrefabDefinitions: 2,
    DespawnedGhosts: 3,
    SpawnedGhosts: 4,
    FullStates: 5,
    Deltas: 6,
    Finished: 7,
} as const;

type SnapshotStage = typeof SnapshotStage[keyof typeof SnapshotStage];

const STAGE_NAMES: readonly string[] = ["idle", "begin", "prefabDefinitions", "despawnedGhosts", "spawnedGhosts", "fullStates", "deltas", "finish"];
const SNAPSHOT_LABEL = "Snapshot";
const NONE_LEFT = 0;
const NO_GHOST_ID = 0;
const NO_PREFAB_INDEX = 0;
const NO_PREFAB_PATH = "";
const NO_SERVER_TICK = 0;
const NOT_CARRIED = 0;
const MASK_BITS_PER_BYTE = 8;
const NO_MASK_BITS = 0;
const INITIAL_MASK_BYTES = 4;
const IMPLIED_COMPONENT_COUNT = 1;
const PREFAB_INDEX_FIELD_FACTOR = 2;
const PREDICTED_SPAWN_KEY_FLAG = 1;
const NO_PREDICTED_SPAWN_KEY_FLAG = 0;
const EARLIEST_SPAWN_TICK = 0;
export const NO_STRAY_MASK_BIT = -1;
export const NO_PREDICTED_SPAWN_TICK = -1;
export const NO_PREDICTED_SPAWN_ORDINAL = -1;

export function changeMaskBytes(bitCount: number): number {
    return Math.ceil(bitCount / MASK_BITS_PER_BYTE);
}

function carriedCountOf(componentCount: number, carried: Uint8Array): number {
    let count = 0;
    for (let c = 0; c < componentCount; c++) {
        if (carried[c] !== NOT_CARRIED) count++;
    }
    return count;
}

class ChangeMask {
    private bytes = new Uint8Array(INITIAL_MASK_BYTES);
    private bitCount = 0;

    public read(reader: NetworkByteReader, bitCount: number): void {
        const byteCount = changeMaskBytes(bitCount);
        if (byteCount > this.bytes.length) this.bytes = new Uint8Array(byteCount);
        for (let i = 0; i < byteCount; i++) this.bytes[i] = reader.u8();
        this.bitCount = bitCount;
    }

    public has(bit: number): boolean {
        return (this.bytes[Math.floor(bit / MASK_BITS_PER_BYTE)] & (1 << (bit % MASK_BITS_PER_BYTE))) !== 0;
    }

    public strayBit(): number {
        const end = changeMaskBytes(this.bitCount) * MASK_BITS_PER_BYTE;
        for (let bit = this.bitCount; bit < end; bit++) {
            if (this.has(bit)) return bit;
        }
        return NO_STRAY_MASK_BIT;
    }
}

export class SnapshotWriter {
    private readonly writer: NetworkByteWriter;
    private stage: SnapshotStage = SnapshotStage.Idle;
    private itemsLeft = NONE_LEFT;
    private componentsLeft = NONE_LEFT;
    private previousGhostId = NO_GHOST_ID;
    private maskByte = NO_MASK_BITS;
    private maskBits = 0;
    private serverTick = NO_SERVER_TICK;

    public constructor(initialCapacityBytes?: number) {
        this.writer = new NetworkByteWriter(initialCapacityBytes);
    }

    public get capacity(): number {
        return this.writer.capacity;
    }

    public get length(): number {
        return this.writer.length;
    }

    public begin(serverTick: number): void {
        this.writer.reset();
        this.writer.u32(serverTick);
        this.serverTick = serverTick;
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
        this.writer.varuint(prefabIndex * PREFAB_INDEX_FIELD_FACTOR + NO_PREDICTED_SPAWN_KEY_FLAG);
    }

    public spawnedPredictedGhost(ghostId: number, prefabIndex: number, spawnTick: number, spawnOrdinal: number): void {
        if (!(spawnTick >= EARLIEST_SPAWN_TICK && spawnTick <= this.serverTick)) {
            throw new RangeError(`SnapshotWriter: spawnedPredictedGhost(${ghostId}) has spawn tick ${spawnTick}, which is not between ${EARLIEST_SPAWN_TICK} and the snapshot's server tick ${this.serverTick}`);
        }
        this.takeItem(SnapshotStage.SpawnedGhosts, "spawnedPredictedGhost");
        this.writer.varuint(ghostId);
        this.writer.varuint(prefabIndex * PREFAB_INDEX_FIELD_FACTOR + PREDICTED_SPAWN_KEY_FLAG);
        this.writer.varuint(this.serverTick - spawnTick);
        this.writer.varuint(spawnOrdinal);
    }

    public fullStates(count: number): void {
        this.startSection(SnapshotStage.SpawnedGhosts, SnapshotStage.FullStates, count);
    }

    public fullState(ghostId: number, componentCount: number): void {
        this.requireItem(SnapshotStage.FullStates, "fullState");
        this.writeGhostId(ghostId, "fullState");
        this.itemsLeft--;
        this.writer.varuint(componentCount);
        this.componentsLeft = componentCount;
    }

    public componentState(component: ReplicatedComponentLayout, instance: Component): void {
        this.takeComponent("componentState", component);
        encodeReplicatedComponent(this.writer, component, instance);
    }

    public componentStateFromWire(component: ReplicatedComponentLayout, wire: Float64Array): void {
        this.takeComponent("componentStateFromWire", component);
        encodeReplicatedComponentWire(this.writer, component, wire);
    }

    public deltas(count: number): void {
        this.startSection(SnapshotStage.FullStates, SnapshotStage.Deltas, count);
    }

    public ghostDelta(ghostId: number, layout: ReplicationLayout, carried: Uint8Array, current: Float64Array, baseline: Float64Array): void {
        this.requireItem(SnapshotStage.Deltas, "ghostDelta");
        this.writeGhostId(ghostId, "ghostDelta");
        this.itemsLeft--;
        const components = layout.components;
        const isMaskImplied = carriedCountOf(components.length, carried) === IMPLIED_COMPONENT_COUNT;
        if (!isMaskImplied) {
            this.beginMask();
            for (let c = 0; c < components.length; c++) {
                if (carried[c] !== NOT_CARRIED) this.maskBit(replicatedComponentDiffers(components[c], current, baseline));
            }
            this.finishMask();
        }
        for (let c = 0; c < components.length; c++) {
            if (carried[c] === NOT_CARRIED) continue;
            if (isMaskImplied || replicatedComponentDiffers(components[c], current, baseline)) this.componentDelta(components[c], current, baseline);
        }
    }

    public finish(): Uint8Array {
        this.requireSectionDone(SnapshotStage.Deltas, "finish");
        this.stage = SnapshotStage.Finished;
        return this.writer.bytes();
    }

    private componentDelta(component: ReplicatedComponentLayout, current: Float64Array, baseline: Float64Array): void {
        const fields = component.fields, firstSlot = component.slotOffset;
        this.beginMask();
        for (let s = firstSlot; s < firstSlot + component.slotCount; s++) this.maskBit(replicatedSlotDiffers(current, baseline, s));
        this.finishMask();
        for (let f = 0; f < fields.length; f++) {
            const field = fields[f], fieldSlot = firstSlot + field.slotOffset;
            for (let s = fieldSlot; s < fieldSlot + field.slotCount; s++) {
                if (replicatedSlotDiffers(current, baseline, s)) encodeReplicatedSlotDelta(this.writer, component, field, current, baseline, s);
            }
        }
    }

    private beginMask(): void {
        this.maskByte = NO_MASK_BITS;
        this.maskBits = 0;
    }

    private maskBit(set: boolean): void {
        if (set) this.maskByte |= 1 << (this.maskBits % MASK_BITS_PER_BYTE);
        this.maskBits++;
        if (this.maskBits % MASK_BITS_PER_BYTE !== 0) return;
        this.writer.u8(this.maskByte);
        this.maskByte = NO_MASK_BITS;
    }

    private finishMask(): void {
        if (this.maskBits % MASK_BITS_PER_BYTE !== 0) this.writer.u8(this.maskByte);
    }

    private writeGhostId(ghostId: number, call: string): void {
        if (ghostId <= this.previousGhostId) throw new Error(`SnapshotWriter: ${call}(${ghostId}) after ghost ${this.previousGhostId}; ghost ids must increase within a section`);
        this.writer.varuint(ghostId - this.previousGhostId);
        this.previousGhostId = ghostId;
    }

    private takeComponent(call: string, component: ReplicatedComponentLayout): void {
        if (this.stage !== SnapshotStage.FullStates || this.componentsLeft === NONE_LEFT) throw this.outOfOrder(call);
        this.componentsLeft--;
        this.writer.varuint(component.index);
    }

    private startSection(previous: SnapshotStage, next: SnapshotStage, count: number): void {
        this.requireSectionDone(previous, STAGE_NAMES[next]);
        this.writer.varuint(count);
        this.stage = next;
        this.itemsLeft = count;
        this.previousGhostId = NO_GHOST_ID;
    }

    private takeItem(stage: SnapshotStage, call: string): void {
        this.requireItem(stage, call);
        this.itemsLeft--;
    }

    private requireItem(stage: SnapshotStage, call: string): void {
        if (this.stage !== stage || this.itemsLeft === NONE_LEFT || this.componentsLeft !== NONE_LEFT) throw this.outOfOrder(call);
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
    private readonly componentMask = new ChangeMask();
    private readonly slotMask = new ChangeMask();
    private _serverTick = NO_SERVER_TICK;
    private _ghostId = NO_GHOST_ID;
    private _prefabIndex = NO_PREFAB_INDEX;
    private _prefabPath = NO_PREFAB_PATH;
    private _predictedSpawnTick = NO_PREDICTED_SPAWN_TICK;
    private _predictedSpawnOrdinal = NO_PREDICTED_SPAWN_ORDINAL;

    public get serverTick(): number {
        return this._serverTick;
    }

    public get ghostId(): number {
        return this._ghostId;
    }

    public get prefabIndex(): number {
        return this._prefabIndex;
    }

    public get hasPredictedSpawnKey(): boolean {
        return this._predictedSpawnTick !== NO_PREDICTED_SPAWN_TICK;
    }

    public get predictedSpawnTick(): number {
        return this._predictedSpawnTick;
    }

    public get predictedSpawnOrdinal(): number {
        return this._predictedSpawnOrdinal;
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
        const reader = this.reader;
        this._ghostId = reader.varuint();
        const prefabField = reader.varuint();
        this._prefabIndex = Math.floor(prefabField / PREFAB_INDEX_FIELD_FACTOR);
        if (prefabField % PREFAB_INDEX_FIELD_FACTOR === NO_PREDICTED_SPAWN_KEY_FLAG) {
            this._predictedSpawnTick = NO_PREDICTED_SPAWN_TICK;
            this._predictedSpawnOrdinal = NO_PREDICTED_SPAWN_ORDINAL;
            return;
        }
        const ticksBefore = reader.varuint();
        if (ticksBefore > this._serverTick) throw reader.malformed(`spawns ghost ${this._ghostId} with a predicted spawn ${ticksBefore} ticks before server tick ${this._serverTick}`);
        this._predictedSpawnTick = this._serverTick - ticksBefore;
        this._predictedSpawnOrdinal = reader.varuint();
    }

    public fullStateCount(): number {
        this._ghostId = NO_GHOST_ID;
        return this.reader.varuint();
    }

    public readFullState(): number {
        this._ghostId += this.reader.varuint();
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

    public readComponentWire(component: ReplicatedComponentLayout, wire: Float64Array): void {
        decodeReplicatedComponentWire(this.reader, component, wire);
    }

    public deltaCount(): number {
        this._ghostId = NO_GHOST_ID;
        return this.reader.varuint();
    }

    public readDeltaGhostId(): number {
        this._ghostId += this.reader.varuint();
        return this._ghostId;
    }

    public readGhostDelta(layout: ReplicationLayout, carried: Uint8Array, wire: Float64Array): void {
        const components = layout.components, mask = this.componentMask;
        const componentCount = carriedCountOf(components.length, carried);
        if (componentCount === IMPLIED_COMPONENT_COUNT) {
            for (let c = 0; c < components.length; c++) {
                if (carried[c] !== NOT_CARRIED) this.readComponentDelta(components[c], wire);
            }
            return;
        }
        mask.read(this.reader, componentCount);
        const stray = mask.strayBit();
        if (stray !== NO_STRAY_MASK_BIT) {
            throw this.reader.malformed(`sets component bit ${stray} in the delta for ghost ${this._ghostId}, which carries ${componentCount} replicated components`);
        }
        let bit = 0;
        for (let c = 0; c < components.length; c++) {
            if (carried[c] === NOT_CARRIED) continue;
            if (mask.has(bit)) this.readComponentDelta(components[c], wire);
            bit++;
        }
    }

    public finish(): void {
        this.reader.finish();
    }

    public malformed(problem: string): MalformedNetworkMessageError {
        return this.reader.malformed(problem);
    }

    private readComponentDelta(component: ReplicatedComponentLayout, wire: Float64Array): void {
        const fields = component.fields, mask = this.slotMask, firstSlot = component.slotOffset;
        mask.read(this.reader, component.slotCount);
        const stray = mask.strayBit();
        if (stray !== NO_STRAY_MASK_BIT) {
            throw this.reader.malformed(`sets slot bit ${stray} in a delta for ${component.schema.name}, which has ${component.slotCount} replicated slots`);
        }
        for (let f = 0; f < fields.length; f++) {
            const field = fields[f];
            for (let s = field.slotOffset; s < field.slotOffset + field.slotCount; s++) {
                if (mask.has(s)) decodeReplicatedSlotDelta(this.reader, component, field, wire, firstSlot + s);
            }
        }
    }
}
