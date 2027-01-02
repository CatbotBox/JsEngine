import type {Component} from "../core/component";
import type {Entity} from "../core/entity";
import {DEFAULT_GHOST_IMPORTANCE, NO_GHOST_SPAWN_ORDINAL, NO_GHOST_SPAWN_TICK} from "./ghost";
import {NO_GHOST_OWNER} from "./ghostOwner";
import {readReplicatedComponentWire} from "./replicatedFieldCodec";
import {replicatedValuesDiffer} from "./replicatedValueDiff";
import type {ReplicatedComponentLayout, ReplicationLayout} from "./replicationLayout";

export const EMPTY_COMPONENT_SET_VERSION = 0;

const NEVER_GATHERED = -1;
const NEVER_SHARED = -1;
const NO_BYTES = 0;
const NEVER_PLACED = -1;
const NO_COMPONENTS = 0;
export const NOT_LISTED = -1;
const CARRIED = 1;
const NOT_CARRIED = 0;
const ORIGIN_UNITS = 0;
const CONNECTION_ID_FIELD = 0;

export class ServerGhost {
    public index = NOT_LISTED;
    public readonly values: Float64Array;
    public readonly previousValues: Float64Array;
    public readonly carried: Uint8Array;
    private readonly gatheredSnapshots: Float64Array;
    private _componentCount = NO_COMPONENTS;
    private _componentSetVersion = EMPTY_COMPONENT_SET_VERSION;
    private _hasChanged = false;
    private sharedSnapshot = NEVER_SHARED;
    private _sharedChangeStart = NO_BYTES;
    private _sharedChangeEnd = NO_BYTES;
    private _ownerId = NO_GHOST_OWNER;
    private _importance = DEFAULT_GHOST_IMPORTANCE;
    private _alwaysRelevant = false;
    private _x = ORIGIN_UNITS;
    private _y = ORIGIN_UNITS;
    private _z = ORIGIN_UNITS;
    private placedSnapshot = NEVER_PLACED;
    private _spawnTick = NO_GHOST_SPAWN_TICK;
    private _spawnOwnerId = NO_GHOST_OWNER;
    private _spawnOrdinal = NO_GHOST_SPAWN_ORDINAL;

    public constructor(
        public readonly id: number,
        public readonly entity: Entity,
        public readonly prefabPath: string,
        public readonly registeredTick: number,
        layout: ReplicationLayout,
    ) {
        this.values = new Float64Array(layout.slotCount);
        this.previousValues = new Float64Array(layout.slotCount);
        this.carried = new Uint8Array(layout.components.length);
        this.gatheredSnapshots = new Float64Array(layout.components.length).fill(NEVER_GATHERED);
    }

    public get componentCount(): number {
        return this._componentCount;
    }

    public get componentSetVersion(): number {
        return this._componentSetVersion;
    }

    public get hasChanged(): boolean {
        return this._hasChanged;
    }

    public get sharedChangeStart(): number {
        return this._sharedChangeStart;
    }

    public get sharedChangeEnd(): number {
        return this._sharedChangeEnd;
    }

    public get ownerId(): number {
        return this._ownerId;
    }

    public get importance(): number {
        return this._importance;
    }

    public get alwaysRelevant(): boolean {
        return this._alwaysRelevant;
    }

    public get x(): number {
        return this._x;
    }

    public get y(): number {
        return this._y;
    }

    public get z(): number {
        return this._z;
    }

    public get spawnTick(): number {
        return this._spawnTick;
    }

    public get spawnOwnerId(): number {
        return this._spawnOwnerId;
    }

    public get spawnOrdinal(): number {
        return this._spawnOrdinal;
    }

    public isPredictedSpawnOf(connectionId: number): boolean {
        return this._spawnOrdinal !== NO_GHOST_SPAWN_ORDINAL && this._spawnOwnerId === connectionId;
    }

    public keyPredictedSpawn(spawnTick: number, ownerId: number): void {
        this._spawnTick = spawnTick;
        this._spawnOwnerId = ownerId;
    }

    public assignSpawnOrdinal(ordinal: number): void {
        this._spawnOrdinal = ordinal;
    }

    public carries(componentIndex: number): boolean {
        return this.carried[componentIndex] !== NOT_CARRIED;
    }

    public gather(component: ReplicatedComponentLayout, instance: Component, snapshot: number): void {
        this.gatheredSnapshots[component.index] = snapshot;
        readReplicatedComponentWire(component, instance, this.values);
    }

    public gatherRelevance(importance: number, alwaysRelevant: boolean): void {
        this._importance = importance;
        this._alwaysRelevant = alwaysRelevant;
    }

    public placeAt(x: number, y: number, z: number, snapshot: number): void {
        this._x = x;
        this._y = y;
        this._z = z;
        this.placedSnapshot = snapshot;
    }

    public isPlacedIn(snapshot: number): boolean {
        return this.placedSnapshot === snapshot;
    }

    public keepPreviousValues(): void {
        if (this._hasChanged) this.previousValues.set(this.values);
    }

    public hasSharedChangeIn(snapshot: number): boolean {
        return this.sharedSnapshot === snapshot;
    }

    public shareChange(start: number, end: number, snapshot: number): void {
        this._sharedChangeStart = start;
        this._sharedChangeEnd = end;
        this.sharedSnapshot = snapshot;
    }

    public settle(snapshot: number, layout: ReplicationLayout, ownerOrNone: ReplicatedComponentLayout | undefined): void {
        const gathered = this.gatheredSnapshots, carried = this.carried;
        let count = NO_COMPONENTS;
        let setChanged = false;
        for (let c = 0; c < carried.length; c++) {
            const presence = gathered[c] === snapshot ? CARRIED : NOT_CARRIED;
            if (carried[c] !== presence) {
                carried[c] = presence;
                setChanged = true;
            }
            count += presence;
        }
        this._componentCount = count;
        if (setChanged) this._componentSetVersion++;
        this._hasChanged = replicatedValuesDiffer(layout, carried, this.values, this.previousValues);
        this._ownerId = this.ownerIn(ownerOrNone);
    }

    private ownerIn(ownerOrNone: ReplicatedComponentLayout | undefined): number {
        if (ownerOrNone === undefined || !this.carries(ownerOrNone.index)) return NO_GHOST_OWNER;
        return this.values[ownerOrNone.slotOffset + ownerOrNone.fields[CONNECTION_ID_FIELD].slotOffset];
    }
}
