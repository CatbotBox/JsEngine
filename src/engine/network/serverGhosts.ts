import type {Component} from "../core/component";
import {ComponentType} from "../core/componentType";
import type {Entity} from "../core/entity";
import type {EntityManager} from "../core/entityManager";
import {getEntityCreationOrder} from "../core/ownership";
import {Resource} from "../core/resource";
import type {World} from "../core/world";
import type {ConnectionInputCommands} from "./connectionInputCommands";
import {DEFAULT_GHOST_IMPORTANCE, FIRST_GHOST_SPAWN_ORDINAL, NO_GHOST_SPAWN_ORDINAL, NO_GHOST_SPAWN_TICK} from "./ghost";
import {GhostOwner, NO_GHOST_OWNER} from "./ghostOwner";
import {distanceWeightOf, isGhostRelevant, ViewpointPosition} from "./ghostRelevancy";
import {NetworkLinkState} from "./networkLink";
import type {NetworkLink} from "./networkLink";
import {NetworkMessageCodec, NetworkMessageKind} from "./networkMessages";
import type {NetworkServerConnection} from "./networkServer";
import {NO_SNAPSHOT_BUDGET_BYTES} from "./networkSettings";
import type {SnapshotBandwidthSettings} from "./networkSettings";
import {readReplicatedComponentWire, replicatedValuesDiffer} from "./replicatedFieldCodec";
import type {ReplicatedComponentLayout, ReplicationLayout} from "./replicationLayout";
import {CandidateKind, NO_PREFAB_DEFINITION, SnapshotCandidates} from "./snapshotCandidates";
import type {SnapshotCandidate} from "./snapshotCandidates";
import {SnapshotWriter} from "./snapshotCodec";

export const FIRST_GHOST_ID = 1;
export const EMPTY_COMPONENT_SET_VERSION = 0;
export const NO_SNAPSHOT = 0;
export const NO_CHANGE_STAMP = 0;

const NEVER_GATHERED = -1;
const NEVER_CHANGED = -1;
const NEVER_PLACED = -1;
const NO_COMPONENTS = 0;
const CARRIED = 1;
const NOT_CARRIED = 0;
const NO_BYTES = 0;
const NO_PRIORITY = 0;
const NO_GHOSTS = 0;
const PREVIOUS = 1;
const ORIGIN_UNITS = 0;
const NEXT_SPAWN_ORDINAL = 1;
const NO_CREATION_ORDER = -1;
const CONNECTION_ID_FIELD = 0;
const BEFORE = -1;
const AFTER = 1;

function creationOrderOf(ghost: ServerGhost): number {
    return getEntityCreationOrder(ghost.entity) ?? NO_CREATION_ORDER;
}

function byPredictedSpawnKey(a: ServerGhost, b: ServerGhost): number {
    if (a.spawnOwnerId !== b.spawnOwnerId) return a.spawnOwnerId - b.spawnOwnerId;
    if (a.spawnTick !== b.spawnTick) return a.spawnTick - b.spawnTick;
    if (a.prefabPath !== b.prefabPath) return a.prefabPath < b.prefabPath ? BEFORE : AFTER;
    return creationOrderOf(a) - creationOrderOf(b);
}

function sharesPredictedSpawnKey(a: ServerGhost, b: ServerGhost): boolean {
    return a.spawnOwnerId === b.spawnOwnerId && a.spawnTick === b.spawnTick && a.prefabPath === b.prefabPath;
}

export class ServerGhost {
    public readonly values: Float64Array;
    public readonly carried: Uint8Array;
    private readonly gatheredSnapshots: Float64Array;
    private _componentCount = NO_COMPONENTS;
    private _componentSetVersion = EMPTY_COMPONENT_SET_VERSION;
    private changedSnapshot = NEVER_CHANGED;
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
        this.carried = new Uint8Array(layout.components.length);
        this.gatheredSnapshots = new Float64Array(layout.components.length).fill(NEVER_GATHERED);
    }

    public get componentCount(): number {
        return this._componentCount;
    }

    public get componentSetVersion(): number {
        return this._componentSetVersion;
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

    public ownerOf(owner: ReplicatedComponentLayout | undefined): number {
        if (owner === undefined || !this.carries(owner.index)) return NO_GHOST_OWNER;
        return this.values[owner.slotOffset + owner.fields[CONNECTION_ID_FIELD].slotOffset];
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

    public markChanged(snapshot: number): void {
        this.changedSnapshot = snapshot;
    }

    public wasChangedIn(snapshot: number): boolean {
        return this.changedSnapshot === snapshot;
    }

    public settleComponents(snapshot: number): void {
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
    }
}

export class ConnectionGhost {
    public readonly baseline: Float64Array;
    private _componentSetVersion: number;
    private _baselineSnapshot: number;

    public constructor(public readonly ghost: ServerGhost, snapshot: number) {
        this.baseline = ghost.values.slice();
        this._componentSetVersion = ghost.componentSetVersion;
        this._baselineSnapshot = snapshot;
    }

    public get componentSetVersion(): number {
        return this._componentSetVersion;
    }

    public get baselineSnapshot(): number {
        return this._baselineSnapshot;
    }

    public hasGhostComponentSet(): boolean {
        return this._componentSetVersion === this.ghost.componentSetVersion;
    }

    public confirm(snapshot: number): void {
        this._baselineSnapshot = snapshot;
    }

    public rebase(snapshot: number): void {
        this.baseline.set(this.ghost.values);
        this._componentSetVersion = this.ghost.componentSetVersion;
        this._baselineSnapshot = snapshot;
    }
}

class GhostConnectionState {
    public readonly ghosts = new Map<number, ConnectionGhost>();
    public readonly prefabIndexByPath = new Map<string, number>();
    public readonly priorities = new Map<number, number>();
    public readonly viewpoint = new ViewpointPosition();
    public oversizeReported = false;
    public seenTick = 0;

    public constructor(public readonly connectionId: number) {
    }
}

function clearViewpoint(state: GhostConnectionState): void {
    state.viewpoint.clear();
}

export class ServerGhosts extends Resource {
    private nextGhostId = FIRST_GHOST_ID;
    private readonly ghosts: ServerGhost[] = [];
    private readonly ghostsById = new Map<number, ServerGhost>();
    private readonly connectionStates = new Map<number, GhostConnectionState>();
    private readonly writer = new SnapshotWriter();
    private readonly codec = new NetworkMessageCodec();
    private readonly candidates = new SnapshotCandidates();
    private snapshot = NO_SNAPSHOT;
    private snapshotChangeStamp = NO_CHANGE_STAMP;
    private _changedSinceStamp = NO_CHANGE_STAMP;
    private trackedTick = 0;
    private _comparedGhosts = 0;
    private _stampSkippedGhosts = 0;
    private _deferredGhosts = NO_GHOSTS;
    private _lastSnapshotBytes = NO_BYTES;
    private readonly despawnedIds: number[] = [];
    private readonly keyedSpawns: ServerGhost[] = [];
    private readonly ghostOwnerType = ComponentType.of(GhostOwner);
    private readonly spawnedPrefabIndices: number[] = [];
    private readonly definedPrefabPaths: string[] = [];
    private readonly definedPrefabIndexByPath = new Map<string, number>();
    private readonly dropUnseenConnection = (state: GhostConnectionState, connectionId: number): void => {
        if (state.seenTick !== this.trackedTick) this.connectionStates.delete(connectionId);
    };

    public get ghostCount(): number {
        return this.ghosts.length;
    }

    public get trackedConnectionCount(): number {
        return this.connectionStates.size;
    }

    public get latestSnapshot(): number {
        return this.snapshot;
    }

    public get changedSinceStamp(): number {
        return this._changedSinceStamp;
    }

    public get comparedGhosts(): number {
        return this._comparedGhosts;
    }

    public get stampSkippedGhosts(): number {
        return this._stampSkippedGhosts;
    }

    public get deferredGhosts(): number {
        return this._deferredGhosts;
    }

    public get lastSnapshotBytes(): number {
        return this._lastSnapshotBytes;
    }

    public ghostWithId(id: number): ServerGhost | undefined {
        return this.ghostsById.get(id);
    }

    public knownGhostIdsOf(connectionId: number): number[] | undefined {
        const records = this.connectionStates.get(connectionId)?.ghosts;
        return records === undefined ? undefined : [...records.keys()];
    }

    public connectionGhostsOf(connectionId: number): ReadonlyMap<number, ConnectionGhost> | undefined {
        return this.connectionStates.get(connectionId)?.ghosts;
    }

    public connectionGhostOf(connectionId: number, ghostId: number): ConnectionGhost | undefined {
        return this.connectionStates.get(connectionId)?.ghosts.get(ghostId);
    }

    public prefabIndexOf(connectionId: number, prefabPath: string): number | undefined {
        return this.connectionStates.get(connectionId)?.prefabIndexByPath.get(prefabPath);
    }

    public viewpointOf(connectionId: number): ViewpointPosition | undefined {
        return this.connectionStates.get(connectionId)?.viewpoint;
    }

    public priorityOf(connectionId: number, ghostId: number): number {
        return this.connectionStates.get(connectionId)?.priorities.get(ghostId) ?? NO_PRIORITY;
    }

    public register(entity: Entity, prefabPath: string, tick: number, layout: ReplicationLayout): number {
        const id = this.nextGhostId++;
        const ghost = new ServerGhost(id, entity, prefabPath, tick, layout);
        this.ghosts.push(ghost);
        this.ghostsById.set(id, ghost);
        return id;
    }

    public keyPredictedSpawn(id: number, spawnTick: number, ownerId: number): void {
        const ghost = this.ghostsById.get(id);
        if (ghost === undefined) return;
        ghost.keyPredictedSpawn(spawnTick, ownerId);
        this.keyedSpawns.push(ghost);
    }

    public assignPredictedSpawnOrdinals(): void {
        const keyed = this.keyedSpawns;
        if (keyed.length === NO_GHOSTS) return;
        keyed.sort(byPredictedSpawnKey);
        let ordinal = FIRST_GHOST_SPAWN_ORDINAL;
        for (let i = 0; i < keyed.length; i++) {
            const continuesKey = i >= PREVIOUS && sharesPredictedSpawnKey(keyed[i - PREVIOUS], keyed[i]);
            ordinal = continuesKey ? ordinal + NEXT_SPAWN_ORDINAL : FIRST_GHOST_SPAWN_ORDINAL;
            keyed[i].assignSpawnOrdinal(ordinal);
        }
        keyed.length = NO_GHOSTS;
    }

    public trackConnections(connections: readonly NetworkServerConnection[], tick: number): void {
        this.trackedTick = tick;
        for (let i = 0; i < connections.length; i++) {
            const id = connections[i].id;
            let state = this.connectionStates.get(id);
            if (state === undefined) {
                state = new GhostConnectionState(id);
                this.connectionStates.set(id, state);
            }
            state.seenTick = tick;
        }
        this.connectionStates.forEach(this.dropUnseenConnection);
    }

    public clearViewpoints(): void {
        this.connectionStates.forEach(clearViewpoint);
    }

    public resolveViewpoint(world: World, connectionId: number, viewpointEntity: Entity): void {
        this.connectionStates.get(connectionId)?.viewpoint.resolve(world, viewpointEntity);
    }

    public dropDespawned(entities: EntityManager): void {
        const ghosts = this.ghosts;
        let kept = 0;
        for (let i = 0; i < ghosts.length; i++) {
            const ghost = ghosts[i];
            if (entities.exists(ghost.entity)) ghosts[kept++] = ghost;
            else this.ghostsById.delete(ghost.id);
        }
        ghosts.length = kept;
    }

    public beginSnapshot(changeStamp: number): number {
        this._changedSinceStamp = this.snapshotChangeStamp;
        this.snapshotChangeStamp = changeStamp;
        return ++this.snapshot;
    }

    public settleComponents(snapshot: number): void {
        const ghosts = this.ghosts;
        for (let i = 0; i < ghosts.length; i++) ghosts[i].settleComponents(snapshot);
    }

    public sendSnapshots(
        connections: readonly NetworkServerConnection[],
        tick: number,
        layout: ReplicationLayout,
        snapshot: number,
        bandwidth: SnapshotBandwidthSettings,
    ): void {
        this._comparedGhosts = 0;
        this._stampSkippedGhosts = 0;
        this._deferredGhosts = NO_GHOSTS;
        let largestBody = NO_BYTES;
        const owner = layout.componentOf(this.ghostOwnerType);
        for (let i = 0; i < connections.length; i++) {
            const connection = connections[i];
            const link = connection.link;
            const state = this.connectionStates.get(connection.id);
            if (link.state !== NetworkLinkState.Open || state === undefined) continue;
            this.collectDespawned(state);
            this.classifyGhosts(state, tick, layout, owner, snapshot, bandwidth.relevancyRadiusUnits);
            const message = this.budgetedMessage(connection, state, tick, layout, snapshot, bandwidth);
            this._deferredGhosts += this.candidates.deferredCount;
            if (message === undefined) continue;
            link.send(message);
            connection.inputs.clearReport();
            this.commit(state, snapshot);
            largestBody = Math.max(largestBody, this.writer.length);
        }
        this._lastSnapshotBytes = largestBody;
    }

    private budgetedMessage(
        connection: NetworkServerConnection,
        state: GhostConnectionState,
        tick: number,
        layout: ReplicationLayout,
        snapshot: number,
        bandwidth: SnapshotBandwidthSettings,
    ): Uint8Array | undefined {
        const candidates = this.candidates, link = connection.link, inputs = connection.inputs;
        const message = this.encodeSnapshot(state, inputs, tick, layout);
        const budgetBytes = snapshotBudgetBytesOf(link, bandwidth.snapshotBudgetBytes);
        if (message.length <= budgetBytes) return message;
        const bodyBytes = this.writer.length, headerBytes = message.length - bodyBytes;
        const fixedBytes = headerBytes + bodyBytes - candidates.measuredBytes();
        if (fixedBytes > link.maxPayloadBytes) {
            candidates.deferAll();
            this.reportOversize(connection, state, fixedBytes);
            return undefined;
        }
        this.prioritize(state, snapshot, bandwidth.relevancyRadiusUnits);
        candidates.selectWithin(budgetBytes - fixedBytes, link.maxPayloadBytes - fixedBytes);
        const unsendable = candidates.unsendable;
        if (unsendable !== undefined) this.reportUnsendable(connection, state, unsendable);
        return this.encodeSnapshot(state, inputs, tick, layout);
    }

    private encodeSnapshot(state: GhostConnectionState, inputs: ConnectionInputCommands, tick: number, layout: ReplicationLayout): Uint8Array {
        this.candidates.fillSections();
        this.assignPrefabIndices(state);
        return this.codec.encode({
            kind: NetworkMessageKind.Snapshot,
            reportedInputTick: inputs.reportedInputTick,
            inputMarginTicks: inputs.reportedMarginTicks,
            lateInputCount: inputs.lateInputCount,
            payload: this.writeSnapshot(state, tick, layout),
        });
    }

    private writeSnapshot(state: GhostConnectionState, tick: number, layout: ReplicationLayout): Uint8Array {
        const writer = this.writer, candidates = this.candidates;
        writer.begin(tick);
        const defined = this.definedPrefabPaths;
        const firstDefinedIndex = state.prefabIndexByPath.size;
        writer.prefabDefinitions(defined.length);
        for (let i = 0; i < defined.length; i++) {
            const start = writer.length;
            writer.prefabDefinition(firstDefinedIndex + i, defined[i]);
            candidates.recordDefinitionBytes(i, writer.length - start);
        }
        const despawned = this.despawnedIds;
        writer.despawnedGhosts(despawned.length);
        for (let i = 0; i < despawned.length; i++) writer.despawnedGhost(despawned[i]);
        const spawned = candidates.spawned, prefabIndices = this.spawnedPrefabIndices;
        writer.spawnedGhosts(spawned.length);
        for (let i = 0; i < spawned.length; i++) {
            const start = writer.length, candidate = spawned[i], ghost = candidate.ghost;
            if (ghost.isPredictedSpawnOf(state.connectionId)) writer.spawnedPredictedGhost(ghost.id, prefabIndices[i], ghost.spawnTick, ghost.spawnOrdinal);
            else writer.spawnedGhost(ghost.id, prefabIndices[i]);
            candidate.bytes = writer.length - start;
        }
        this.writeFullStates(layout);
        const deltas = candidates.deltas;
        writer.deltas(deltas.length);
        for (let i = 0; i < deltas.length; i++) {
            const start = writer.length, candidate = deltas[i], ghost = candidate.ghost;
            writer.ghostDelta(ghost.id, layout, ghost.carried, ghost.values, candidate.record!.baseline);
            candidate.bytes = writer.length - start;
        }
        return writer.finish();
    }

    private writeFullStates(layout: ReplicationLayout): void {
        const writer = this.writer, fullStates = this.candidates.fullStates, components = layout.components;
        writer.fullStates(fullStates.length);
        for (let i = 0; i < fullStates.length; i++) {
            const start = writer.length, candidate = fullStates[i], ghost = candidate.ghost;
            writer.fullState(ghost.id, ghost.componentCount);
            for (let c = 0; c < components.length; c++) {
                if (ghost.carries(c)) writer.componentStateFromWire(components[c], ghost.values);
            }
            const bytes = writer.length - start;
            if (candidate.kind === CandidateKind.Spawn) candidate.bytes += bytes;
            else candidate.bytes = bytes;
        }
    }

    private classifyGhosts(
        state: GhostConnectionState,
        tick: number,
        layout: ReplicationLayout,
        owner: ReplicatedComponentLayout | undefined,
        snapshot: number,
        radiusUnits: number,
    ): void {
        const candidates = this.candidates, despawned = this.despawnedIds, viewpoint = state.viewpoint, priorities = state.priorities;
        const records = state.ghosts, ghosts = this.ghosts, previousSnapshot = snapshot - PREVIOUS, connectionId = state.connectionId;
        candidates.clear();
        for (let i = 0; i < ghosts.length; i++) {
            const ghost = ghosts[i];
            if (ghost.registeredTick >= tick) continue;
            const record = records.get(ghost.id);
            const isOwned = ghost.ownerOf(owner) === connectionId;
            if (!isOwned && !isGhostRelevant(ghost, viewpoint, radiusUnits, record !== undefined, snapshot)) {
                if (record !== undefined) despawned.push(ghost.id);
                if (priorities.size > NO_GHOSTS) priorities.delete(ghost.id);
                continue;
            }
            if (record === undefined) {
                candidates.add(ghost, CandidateKind.Spawn, undefined, isOwned);
                continue;
            }
            if (!record.hasGhostComponentSet()) {
                candidates.add(ghost, CandidateKind.FullState, record, isOwned);
                continue;
            }
            if (record.baselineSnapshot === previousSnapshot && !ghost.wasChangedIn(snapshot)) {
                record.confirm(snapshot);
                this._stampSkippedGhosts++;
                continue;
            }
            this._comparedGhosts++;
            if (replicatedValuesDiffer(layout, ghost.carried, ghost.values, record.baseline)) {
                candidates.add(ghost, CandidateKind.Delta, record, isOwned);
                continue;
            }
            record.confirm(snapshot);
            if (priorities.size > NO_GHOSTS) priorities.delete(ghost.id);
        }
    }

    private prioritize(state: GhostConnectionState, snapshot: number, radiusUnits: number): void {
        const candidates = this.candidates, priorities = state.priorities, viewpoint = state.viewpoint;
        for (let k = 0; k < candidates.count; k++) {
            const candidate = candidates.at(k), ghost = candidate.ghost;
            const accumulated = priorities.get(ghost.id) ?? NO_PRIORITY;
            candidate.priority = accumulated + ghost.importance * distanceWeightOf(ghost, viewpoint, radiusUnits, snapshot);
        }
    }

    private collectDespawned(state: GhostConnectionState): void {
        const despawned = this.despawnedIds, ghostsById = this.ghostsById, priorities = state.priorities;
        despawned.length = 0;
        for (const id of state.ghosts.keys()) {
            if (!ghostsById.has(id)) despawned.push(id);
        }
        if (priorities.size === NO_GHOSTS) return;
        for (const id of priorities.keys()) {
            if (!ghostsById.has(id)) priorities.delete(id);
        }
    }

    private assignPrefabIndices(state: GhostConnectionState): void {
        const spawned = this.candidates.spawned, prefabIndices = this.spawnedPrefabIndices, firstDefinedIndex = state.prefabIndexByPath.size;
        prefabIndices.length = 0;
        this.definedPrefabPaths.length = 0;
        this.definedPrefabIndexByPath.clear();
        for (let i = 0; i < spawned.length; i++) {
            const candidate = spawned[i];
            const index = this.prefabIndexFor(state, candidate.ghost.prefabPath);
            prefabIndices.push(index);
            candidate.definition = index >= firstDefinedIndex ? index - firstDefinedIndex : NO_PREFAB_DEFINITION;
        }
    }

    private prefabIndexFor(state: GhostConnectionState, prefabPath: string): number {
        const known = state.prefabIndexByPath.get(prefabPath);
        if (known !== undefined) return known;
        const defined = this.definedPrefabIndexByPath.get(prefabPath);
        if (defined !== undefined) return defined;
        const index = state.prefabIndexByPath.size + this.definedPrefabPaths.length;
        this.definedPrefabPaths.push(prefabPath);
        this.definedPrefabIndexByPath.set(prefabPath, index);
        return index;
    }

    private commit(state: GhostConnectionState, snapshot: number): void {
        const records = state.ghosts, despawned = this.despawnedIds, candidates = this.candidates;
        const spawned = candidates.spawned, fullStates = candidates.fullStates, deltas = candidates.deltas;
        for (let i = 0; i < despawned.length; i++) records.delete(despawned[i]);
        for (let i = 0; i < spawned.length; i++) records.set(spawned[i].ghost.id, new ConnectionGhost(spawned[i].ghost, snapshot));
        for (let i = 0; i < fullStates.length; i++) records.get(fullStates[i].ghost.id)!.rebase(snapshot);
        for (let i = 0; i < deltas.length; i++) deltas[i].record!.rebase(snapshot);
        const defined = this.definedPrefabPaths;
        const firstDefinedIndex = state.prefabIndexByPath.size;
        for (let i = 0; i < defined.length; i++) state.prefabIndexByPath.set(defined[i], firstDefinedIndex + i);
        this.settlePriorities(state.priorities);
    }

    private settlePriorities(priorities: Map<number, number>): void {
        const candidates = this.candidates;
        if (candidates.deferredCount === NO_GHOSTS && priorities.size === NO_GHOSTS) return;
        for (let k = 0; k < candidates.count; k++) {
            const candidate = candidates.at(k);
            if (candidate.isSelected) priorities.delete(candidate.ghost.id);
            else priorities.set(candidate.ghost.id, candidate.priority);
        }
    }

    private reportOversize(connection: NetworkServerConnection, state: GhostConnectionState, messageBytes: number): void {
        if (state.oversizeReported) return;
        state.oversizeReported = true;
        console.error(`GhostSendSystem: the snapshot for network connection ${connection.id} is ${messageBytes} bytes without any ghost state (its header and despawns), `
            + `above the ${connection.link.maxPayloadBytes}-byte payload cap of its link (NetworkSettings.maxMessageBytes less the frame header); it was not sent`);
    }

    private reportUnsendable(connection: NetworkServerConnection, state: GhostConnectionState, candidate: SnapshotCandidate): void {
        if (state.oversizeReported) return;
        state.oversizeReported = true;
        console.error(`GhostSendSystem: ghost ${candidate.ghost.id} (${candidate.ghost.prefabPath}) needs ${candidate.bytes} bytes, more than the `
            + `${connection.link.maxPayloadBytes}-byte payload cap of network connection ${connection.id}'s link leaves beside the snapshot header; it is not sent to that connection`);
    }
}

function snapshotBudgetBytesOf(link: NetworkLink, snapshotBudgetBytes: number): number {
    const capBytes = link.maxPayloadBytes;
    return snapshotBudgetBytes > NO_SNAPSHOT_BUDGET_BYTES ? Math.min(snapshotBudgetBytes, capBytes) : capBytes;
}
