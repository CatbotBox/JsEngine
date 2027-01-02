import {ComponentType} from "../core/componentType";
import type {Entity} from "../core/entity";
import type {EntityManager} from "../core/entityManager";
import {getEntityCreationOrder} from "../core/ownership";
import {Resource} from "../core/resource";
import type {World} from "../core/world";
import {ConnectionGhost} from "./connectionGhost";
import type {ConnectionInputCommands} from "./connectionInputCommands";
import {FIRST_GHOST_SPAWN_ORDINAL} from "./ghost";
import {GhostGrid} from "./ghostGrid";
import {GhostMarks, NO_MARK} from "./ghostMarks";
import {GhostOwner} from "./ghostOwner";
import {distanceWeightOf, isGhostRelevant, NO_RELEVANCY_RADIUS, ViewpointPosition} from "./ghostRelevancy";
import {NetworkLinkState} from "./networkLink";
import type {NetworkLink} from "./networkLink";
import {NetworkMessageCodec} from "./networkMessageCodec";
import {NetworkMessageKind} from "./networkMessages";
import type {NetworkServerConnection} from "./networkServer";
import {NO_SNAPSHOT_BUDGET_BYTES} from "./networkSettings";
import type {SnapshotBandwidthSettings} from "./networkSettings";
import {replicatedValuesDiffer} from "./replicatedValueDiff";
import type {ReplicationLayout} from "./replicationLayout";
import {NOT_LISTED, ServerGhost} from "./serverGhost";
import {SharedGhostChanges} from "./sharedGhostChanges";
import {CandidateKind, NO_PREFAB_DEFINITION} from "./snapshotCandidate";
import type {SnapshotCandidate} from "./snapshotCandidate";
import {SnapshotCandidates} from "./snapshotCandidates";
import {SnapshotWriter} from "./snapshotCodec";

export const FIRST_GHOST_ID = 1;
export const NO_SNAPSHOT = 0;

const NO_BYTES = 0;
const NO_PRIORITY = 0;
const NO_GHOSTS = 0;
const FIRST_INDEX = 0;
const NEXT = 1;
const EVERY_GHOST = undefined;
const PREVIOUS = 1;
const NEXT_SPAWN_ORDINAL = 1;
const NO_CREATION_ORDER = -1;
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

class GhostConnectionState {
    public readonly ghosts = new Map<number, ConnectionGhost>();
    public readonly prefabIndexByPath = new Map<string, number>();
    public readonly priorities = new Map<number, number>();
    public readonly viewpoint = new ViewpointPosition();
    public oversizeReported = false;
    public settledSnapshot = NO_SNAPSHOT;
    public seenTick = 0;

    public constructor(public readonly connectionId: number, public readonly link: NetworkLink) {
    }
}

function forgetState(record: ConnectionGhost): void {
    record.forgetState();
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
    private readonly sharedChanges = new SharedGhostChanges();
    private readonly codec = new NetworkMessageCodec();
    private readonly candidates = new SnapshotCandidates();
    private snapshot = NO_SNAPSHOT;
    private trackedTick = 0;
    private _changedGhosts = NO_GHOSTS;
    private _deferredGhosts = NO_GHOSTS;
    private _lastSnapshotBytes = NO_BYTES;
    private readonly grid = new GhostGrid();
    private readonly marks = new GhostMarks();
    private gridSnapshot = NO_SNAPSHOT;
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

    public get changedGhosts(): number {
        return this._changedGhosts;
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
        ghost.index = this.ghosts.length;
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
            const {id, link} = connections[i];
            let state = this.connectionStates.get(id);
            if (state?.link !== link) {
                state = new GhostConnectionState(id, link);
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
            if (entities.exists(ghost.entity)) {
                ghost.index = kept;
                ghosts[kept++] = ghost;
                continue;
            }
            ghost.index = NOT_LISTED;
            this.ghostsById.delete(ghost.id);
        }
        ghosts.length = kept;
    }

    public beginSnapshot(): number {
        const ghosts = this.ghosts;
        for (let i = 0; i < ghosts.length; i++) ghosts[i].keepPreviousValues();
        this.sharedChanges.clear();
        return ++this.snapshot;
    }

    public settle(snapshot: number, layout: ReplicationLayout): void {
        const ghosts = this.ghosts, ownerOrNone = layout.componentOf(this.ghostOwnerType);
        this._changedGhosts = NO_GHOSTS;
        for (let i = 0; i < ghosts.length; i++) {
            ghosts[i].settle(snapshot, layout, ownerOrNone);
            if (ghosts[i].hasChanged) this._changedGhosts++;
        }
    }

    public sendSnapshots(
        connections: readonly NetworkServerConnection[],
        tick: number,
        layout: ReplicationLayout,
        snapshot: number,
        bandwidth: SnapshotBandwidthSettings,
    ): void {
        this._deferredGhosts = NO_GHOSTS;
        let largestBody = NO_BYTES;
        for (let i = 0; i < connections.length; i++) {
            const connection = connections[i];
            const link = connection.link;
            const state = this.connectionStates.get(connection.id);
            if (link.state !== NetworkLinkState.Open || state === undefined) continue;
            if (state.settledSnapshot !== snapshot - PREVIOUS) state.ghosts.forEach(forgetState);
            state.settledSnapshot = snapshot;
            const marksOrAll = this.marksFor(state, bandwidth.relevancyRadiusUnits, snapshot);
            this.collectDespawned(state, marksOrAll);
            this.classifyGhosts(state, marksOrAll, tick, layout, snapshot, bandwidth.relevancyRadiusUnits);
            const message = this.budgetedMessage(connection, state, tick, layout, snapshot, bandwidth);
            this.keepBaselinesOfDeferred();
            this._deferredGhosts += this.candidates.deferredCount;
            if (message === undefined) {
                this.keepBaselinesOfUnsentDespawns(state);
                continue;
            }
            link.send(message);
            connection.inputs.clearReport();
            this.commit(state);
            largestBody = Math.max(largestBody, this.writer.length);
        }
        this._lastSnapshotBytes = largestBody;
    }

    private marksFor({viewpoint, connectionId}: GhostConnectionState, radiusUnits: number, snapshot: number): GhostMarks | undefined {
        if (!(radiusUnits > NO_RELEVANCY_RADIUS && Number.isFinite(radiusUnits)) || !viewpoint.isResolved) return EVERY_GHOST;
        const {ghosts, grid, marks} = this;
        if (this.gridSnapshot !== snapshot) grid.fill(ghosts, radiusUnits, snapshot);
        this.gridSnapshot = snapshot;
        marks.clear(ghosts.length);
        grid.markPossiblyRelevant(viewpoint, connectionId, marks);
        return marks;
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
        const message = this.encodeSnapshot(state, inputs, tick, layout, snapshot);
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
        return this.encodeSnapshot(state, inputs, tick, layout, snapshot);
    }

    private encodeSnapshot(state: GhostConnectionState, inputs: ConnectionInputCommands, tick: number, layout: ReplicationLayout, snapshot: number): Uint8Array {
        this.candidates.fillSections();
        this.assignPrefabIndices(state);
        return this.codec.encode({
            kind: NetworkMessageKind.Snapshot,
            reportedInputTick: inputs.reportedInputTick,
            inputMarginTicks: inputs.reportedMarginTicks,
            lateInputCount: inputs.lateInputCount,
            payload: this.writeSnapshot(state, tick, layout, snapshot),
        });
    }

    private writeSnapshot(state: GhostConnectionState, tick: number, layout: ReplicationLayout, snapshot: number): Uint8Array {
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
            const start = writer.length, candidate = deltas[i], ghost = candidate.ghost, baseline = candidate.record!.baselineWhenBehind;
            if (baseline === undefined) this.sharedChanges.writeTo(writer, ghost, layout, snapshot);
            else writer.ghostDelta(ghost.id, layout, ghost.carried, ghost.values, baseline);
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
        marksOrAll: GhostMarks | undefined,
        tick: number,
        layout: ReplicationLayout,
        snapshot: number,
        radiusUnits: number,
    ): void {
        const candidates = this.candidates, despawned = this.despawnedIds, viewpoint = state.viewpoint, priorities = state.priorities;
        const records = state.ghosts, ghosts = this.ghosts, connectionId = state.connectionId;
        candidates.clear();
        for (let i = this.nextVisited(FIRST_INDEX, marksOrAll); i !== NO_MARK; i = this.nextVisited(i + NEXT, marksOrAll)) {
            const ghost = ghosts[i];
            if (ghost.registeredTick >= tick) continue;
            const record = records.get(ghost.id);
            const isOwned = ghost.ownerId === connectionId;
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
            const baseline = record.baselineWhenBehind;
            if (baseline === undefined ? ghost.hasChanged : replicatedValuesDiffer(layout, ghost.carried, ghost.values, baseline)) {
                candidates.add(ghost, CandidateKind.Delta, record, isOwned);
                continue;
            }
            if (baseline === undefined) continue;
            record.catchUp();
            if (priorities.size > NO_GHOSTS) priorities.delete(ghost.id);
        }
    }

    private nextVisited(index: number, marksOrAll: GhostMarks | undefined): number {
        if (marksOrAll !== EVERY_GHOST) return marksOrAll.firstFrom(index);
        return index < this.ghosts.length ? index : NO_MARK;
    }

    private prioritize(state: GhostConnectionState, snapshot: number, radiusUnits: number): void {
        const candidates = this.candidates, priorities = state.priorities, viewpoint = state.viewpoint;
        for (let k = 0; k < candidates.count; k++) {
            const candidate = candidates.at(k), ghost = candidate.ghost;
            const accumulated = priorities.get(ghost.id) ?? NO_PRIORITY;
            candidate.priority = accumulated + ghost.importance * distanceWeightOf(ghost, viewpoint, radiusUnits, snapshot);
        }
    }

    private collectDespawned(state: GhostConnectionState, marksOrAll: GhostMarks | undefined): void {
        const despawned = this.despawnedIds, ghostsById = this.ghostsById, priorities = state.priorities;
        despawned.length = 0;
        for (const {ghost} of state.ghosts.values()) {
            if (ghost.index === NOT_LISTED) despawned.push(ghost.id);
            else marksOrAll?.mark(ghost.index);
        }
        if (priorities.size === NO_GHOSTS) return;
        for (const id of priorities.keys()) {
            const ghost = ghostsById.get(id);
            if (ghost === undefined) priorities.delete(id);
            else marksOrAll?.mark(ghost.index);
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

    private keepBaselinesOfDeferred(): void {
        const candidates = this.candidates;
        if (candidates.deferredCount === NO_GHOSTS) return;
        for (let k = 0; k < candidates.count; k++) {
            const candidate = candidates.at(k);
            if (candidate.kind === CandidateKind.Delta && !candidate.isSelected) candidate.record!.fallBehind();
        }
    }

    private keepBaselinesOfUnsentDespawns({ghosts}: GhostConnectionState): void {
        const despawned = this.despawnedIds;
        for (let i = 0; i < despawned.length; i++) ghosts.get(despawned[i])!.fallBehind();
    }

    private commit(state: GhostConnectionState): void {
        const records = state.ghosts, despawned = this.despawnedIds, candidates = this.candidates;
        const spawned = candidates.spawned, fullStates = candidates.fullStates, deltas = candidates.deltas;
        for (let i = 0; i < despawned.length; i++) records.delete(despawned[i]);
        for (let i = 0; i < spawned.length; i++) records.set(spawned[i].ghost.id, new ConnectionGhost(spawned[i].ghost));
        for (let i = 0; i < fullStates.length; i++) records.get(fullStates[i].ghost.id)!.catchUp();
        for (let i = 0; i < deltas.length; i++) deltas[i].record!.catchUp();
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
