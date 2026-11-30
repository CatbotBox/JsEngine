import type {Component} from "../core/component";
import type {Entity} from "../core/entity";
import type {EntityManager} from "../core/entityManager";
import {Resource} from "../core/resource";
import {NetworkLinkState} from "./networkLink";
import {NetworkMessageCodec, NetworkMessageKind} from "./networkMessages";
import type {NetworkServerConnection} from "./networkServer";
import type {ReplicatedComponentLayout, ReplicationLayout} from "./replicationLayout";
import {SnapshotWriter} from "./snapshotCodec";

export const FIRST_GHOST_ID = 1;

const NEVER_GATHERED = -1;
const NO_COMPONENTS = 0;
const NO_SNAPSHOT = 0;

export class ServerGhost {
    private readonly gatheredComponents: (Component | undefined)[];
    private readonly gatheredSnapshots: number[];
    private gatheredCount = NO_COMPONENTS;
    private countedSnapshot = NEVER_GATHERED;

    public constructor(
        public readonly id: number,
        public readonly entity: Entity,
        public readonly prefabPath: string,
        public readonly registeredTick: number,
        layoutComponentCount: number,
    ) {
        this.gatheredComponents = new Array<Component | undefined>(layoutComponentCount).fill(undefined);
        this.gatheredSnapshots = new Array<number>(layoutComponentCount).fill(NEVER_GATHERED);
    }

    public gather(component: ReplicatedComponentLayout, instance: Component, snapshot: number): void {
        if (this.countedSnapshot !== snapshot) {
            this.countedSnapshot = snapshot;
            this.gatheredCount = NO_COMPONENTS;
        }
        const index = component.index;
        if (this.gatheredSnapshots[index] !== snapshot) this.gatheredCount++;
        this.gatheredSnapshots[index] = snapshot;
        this.gatheredComponents[index] = instance;
    }

    public componentCountIn(snapshot: number): number {
        return this.countedSnapshot === snapshot ? this.gatheredCount : NO_COMPONENTS;
    }

    public gatheredComponentIn(componentIndex: number, snapshot: number): Component | undefined {
        return this.gatheredSnapshots[componentIndex] === snapshot ? this.gatheredComponents[componentIndex] : undefined;
    }
}

class GhostConnectionState {
    public readonly knownGhostIds = new Set<number>();
    public readonly prefabIndexByPath = new Map<string, number>();
    public oversizeReported = false;
    public seenTick = 0;
}

export class ServerGhosts extends Resource {
    private nextGhostId = FIRST_GHOST_ID;
    private readonly ghosts: ServerGhost[] = [];
    private readonly ghostsById = new Map<number, ServerGhost>();
    private readonly connectionStates = new Map<number, GhostConnectionState>();
    private readonly writer = new SnapshotWriter();
    private readonly codec = new NetworkMessageCodec();
    private snapshot = NO_SNAPSHOT;
    private trackedTick = 0;
    private readonly despawnedIds: number[] = [];
    private readonly spawned: ServerGhost[] = [];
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

    public ghostWithId(id: number): ServerGhost | undefined {
        return this.ghostsById.get(id);
    }

    public knownGhostIdsOf(connectionId: number): ReadonlySet<number> | undefined {
        return this.connectionStates.get(connectionId)?.knownGhostIds;
    }

    public prefabIndexOf(connectionId: number, prefabPath: string): number | undefined {
        return this.connectionStates.get(connectionId)?.prefabIndexByPath.get(prefabPath);
    }

    public register(entity: Entity, prefabPath: string, tick: number, layoutComponentCount: number): number {
        const id = this.nextGhostId++;
        const ghost = new ServerGhost(id, entity, prefabPath, tick, layoutComponentCount);
        this.ghosts.push(ghost);
        this.ghostsById.set(id, ghost);
        return id;
    }

    public trackConnections(connections: readonly NetworkServerConnection[], tick: number): void {
        this.trackedTick = tick;
        for (let i = 0; i < connections.length; i++) {
            const id = connections[i].id;
            let state = this.connectionStates.get(id);
            if (state === undefined) {
                state = new GhostConnectionState();
                this.connectionStates.set(id, state);
            }
            state.seenTick = tick;
        }
        this.connectionStates.forEach(this.dropUnseenConnection);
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

    public beginSnapshot(): number {
        return ++this.snapshot;
    }

    public sendSnapshots(connections: readonly NetworkServerConnection[], tick: number, layout: ReplicationLayout, snapshot: number): void {
        const stateCount = this.stateCountIn(tick, snapshot);
        for (let i = 0; i < connections.length; i++) {
            const connection = connections[i];
            const link = connection.link;
            const state = this.connectionStates.get(connection.id);
            if (link.state !== NetworkLinkState.Open || state === undefined) continue;
            const body = this.writeSnapshot(state, tick, layout, snapshot, stateCount);
            const message = this.codec.encode({kind: NetworkMessageKind.Snapshot, payload: body});
            if (message.length > link.maxPayloadBytes) {
                this.reportOversize(connection, state, message.length);
                continue;
            }
            link.send(message);
            this.commit(state);
        }
    }

    private stateCountIn(tick: number, snapshot: number): number {
        const ghosts = this.ghosts;
        let count = 0;
        for (let i = 0; i < ghosts.length; i++) {
            const ghost = ghosts[i];
            if (ghost.registeredTick < tick && ghost.componentCountIn(snapshot) > NO_COMPONENTS) count++;
        }
        return count;
    }

    private writeSnapshot(state: GhostConnectionState, tick: number, layout: ReplicationLayout, snapshot: number, stateCount: number): Uint8Array {
        this.collectDespawned(state);
        this.collectSpawned(state, tick);
        const writer = this.writer;
        writer.begin(tick);
        const defined = this.definedPrefabPaths;
        const firstDefinedIndex = state.prefabIndexByPath.size;
        writer.prefabDefinitions(defined.length);
        for (let i = 0; i < defined.length; i++) writer.prefabDefinition(firstDefinedIndex + i, defined[i]);
        const despawned = this.despawnedIds;
        writer.despawnedGhosts(despawned.length);
        for (let i = 0; i < despawned.length; i++) writer.despawnedGhost(despawned[i]);
        const spawned = this.spawned, prefabIndices = this.spawnedPrefabIndices;
        writer.spawnedGhosts(spawned.length);
        for (let i = 0; i < spawned.length; i++) writer.spawnedGhost(spawned[i].id, prefabIndices[i]);
        writer.ghostStates(stateCount);
        this.writeGhostStates(tick, layout, snapshot);
        return writer.finish();
    }

    private writeGhostStates(tick: number, layout: ReplicationLayout, snapshot: number): void {
        const writer = this.writer, ghosts = this.ghosts, components = layout.components;
        for (let i = 0; i < ghosts.length; i++) {
            const ghost = ghosts[i];
            if (ghost.registeredTick >= tick) continue;
            const count = ghost.componentCountIn(snapshot);
            if (count === NO_COMPONENTS) continue;
            writer.ghostState(ghost.id, count);
            for (let c = 0; c < components.length; c++) {
                const instance = ghost.gatheredComponentIn(c, snapshot);
                if (instance !== undefined) writer.componentState(components[c], instance);
            }
        }
    }

    private collectDespawned(state: GhostConnectionState): void {
        const despawned = this.despawnedIds, ghostsById = this.ghostsById;
        despawned.length = 0;
        for (const id of state.knownGhostIds) {
            if (!ghostsById.has(id)) despawned.push(id);
        }
    }

    private collectSpawned(state: GhostConnectionState, tick: number): void {
        const spawned = this.spawned, prefabIndices = this.spawnedPrefabIndices, known = state.knownGhostIds, ghosts = this.ghosts;
        spawned.length = 0;
        prefabIndices.length = 0;
        this.definedPrefabPaths.length = 0;
        this.definedPrefabIndexByPath.clear();
        for (let i = 0; i < ghosts.length; i++) {
            const ghost = ghosts[i];
            if (ghost.registeredTick >= tick || known.has(ghost.id)) continue;
            spawned.push(ghost);
            prefabIndices.push(this.prefabIndexFor(state, ghost.prefabPath));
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

    private commit(state: GhostConnectionState): void {
        const known = state.knownGhostIds, despawned = this.despawnedIds, spawned = this.spawned, defined = this.definedPrefabPaths;
        for (let i = 0; i < despawned.length; i++) known.delete(despawned[i]);
        for (let i = 0; i < spawned.length; i++) known.add(spawned[i].id);
        const firstDefinedIndex = state.prefabIndexByPath.size;
        for (let i = 0; i < defined.length; i++) state.prefabIndexByPath.set(defined[i], firstDefinedIndex + i);
    }

    private reportOversize(connection: NetworkServerConnection, state: GhostConnectionState, messageBytes: number): void {
        if (state.oversizeReported) return;
        state.oversizeReported = true;
        console.error(`GhostSendSystem: the snapshot for network connection ${connection.id} is ${messageBytes} bytes, above the ${connection.link.maxPayloadBytes}-byte payload cap `
            + "of its link (NetworkSettings.maxMessageBytes less the frame header); it was not sent, and snapshots that stay this large will not be sent either");
    }
}
