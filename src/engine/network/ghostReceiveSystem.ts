import type {Entity} from "../core/entity";
import type {EntityCommandBuffer} from "../core/entityCommandBuffer";
import {EntityCommandBufferSystem} from "../core/entityCommandBufferSystem";
import {NetworkRoles} from "../core/networkRoles";
import {RootSystemGroup} from "../core/rootSystemGroup";
import {System} from "../core/system";
import {MovedOutsidePhysics} from "../motion/externallyMoved";
import {DataAssets} from "../scene/dataAssets";
import type {PrefabAsset} from "../scene/prefabAsset";
import {PrefabSpawner} from "../scene/prefabSpawner";
import {ClientGhost, ClientGhosts, NO_DESPAWN_TICK, unspawnedGhost} from "./clientGhosts";
import {Ghost, GhostMode} from "./ghost";
import {GhostSamples} from "./ghostSamples";
import {NetworkClient, NetworkClientState} from "./networkClient";
import {NetworkId} from "./networkId";
import {MalformedNetworkMessageError} from "./networkMessages";
import {NetworkStats} from "./networkStats";
import {wireToReplicatedSlots} from "./replicatedFieldCodec";
import type {ReplicationLayout} from "./replicationLayout";
import {SnapshotReader} from "./snapshotCodec";
import {BeforeTranslationSystemGroup} from "../core/beforeTranslationSystemGroup";
import {InputSystem} from "../input/inputSystem";
import {SimulationSystemGroup} from "../core/simulationSystemGroup";
import type {SystemCtor} from "../core/system";

const DISABLED = false;
const NO_STATE = 0;
const NO_COMPONENTS = 0;
const NO_COMPONENT_INDEX = -1;
const NO_PREFAB_LOADER_REASON = "this world has no DataAssets or PrefabSpawner resource; create a SceneManager first";
const NO_ENTITIES = 0;

function describeError(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}

export class GhostReceiveSystem extends System {
    private readonly locallySpawnedGhosts = this.createEntityQuery([Ghost], [NetworkId]);
    private readonly reader = new SnapshotReader();
    private valuesLayout: ReplicationLayout | undefined;
    private valueOffsets = new Int32Array(0);
    private values = new Float64Array(0);
    private receivedStates = new Float64Array(0);
    private state = NO_STATE;
    private locallySpawnedGhostReported = false;

    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return RootSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [InputSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [BeforeTranslationSystemGroup, SimulationSystemGroup];
    }

    protected override onCreate(): void {
        this.requireResourceForUpdate(NetworkClient);
    }

    public onUpdate(): void {
        const resources = this.world.resources;
        const client = resources.get(NetworkClient);
        const ghosts = resources.getOrCreate(ClientGhosts);
        const stats = resources.getOrCreate(NetworkStats);
        const commands = this.world.getOrCreateSystem(EntityCommandBufferSystem).getEntityCommandBuffer();
        if (ghosts.connectionId !== client.connectionId) ghosts.reset(commands, client.connectionId);
        this.receiveAll(client, ghosts, stats, commands);
        ghosts.expirePredictedSpawns(commands);
        stats.ghostCount = ghosts.ghostCount;
        stats.predictedSpawnMissCount = ghosts.predictedSpawnMissCount;
        if (client.state === NetworkClientState.Connected) this.reportLocallySpawnedGhost();
    }

    private reportLocallySpawnedGhost(): void {
        if (this.locallySpawnedGhostReported || this.locallySpawnedGhosts.entityCountIncludingDisabled() === NO_ENTITIES) return;
        this.locallySpawnedGhostReported = true;
        console.warn("GhostReceiveSystem: this connected client has an entity with a Ghost that neither the server sent nor spawnGhost spawned "
            + "(a plain PrefabSpawner.spawn, or a Ghost placed in a scene); it is not replicated or predicted and is left alone. "
            + "Spawn ghosts on the server, or through spawnGhost from a predicted system");
    }

    private receiveAll(client: NetworkClient, ghosts: ClientGhosts, stats: NetworkStats, commands: EntityCommandBuffer): void {
        const bodies = client.receivedSnapshots;
        if (bodies.length === 0) return;
        const layout = client.replicationLayout;
        this.useLayout(layout);
        for (let i = 0; i < bodies.length; i++) {
            try {
                this.receive(bodies[i], ghosts, layout, commands);
            } catch (error) {
                if (!(error instanceof MalformedNetworkMessageError)) throw error;
                client.closeWithMalformedMessage(error.message);
                return;
            }
            stats.lastSnapshotBytes = bodies[i].length;
        }
    }

    private useLayout(layout: ReplicationLayout): void {
        if (layout === this.valuesLayout) return;
        const components = layout.components;
        const offsets = new Int32Array(components.length);
        for (let c = 0; c < components.length; c++) offsets[c] = components[c].slotOffset;
        this.valuesLayout = layout;
        this.valueOffsets = offsets;
        this.values = new Float64Array(layout.slotCount);
        this.receivedStates = new Float64Array(components.length);
    }

    private receive(body: Uint8Array, ghosts: ClientGhosts, layout: ReplicationLayout, commands: EntityCommandBuffer): void {
        const reader = this.reader;
        const serverTick = reader.begin(body);
        ghosts.requireLaterServerTick(serverTick);
        for (let n = reader.prefabDefinitionCount(); n > 0; n--) {
            reader.readPrefabDefinition();
            ghosts.definePrefab(reader.prefabIndex, reader.prefabPath, serverTick);
        }
        for (let n = reader.despawnedGhostCount(); n > 0; n--) ghosts.markDespawned(reader.readDespawnedGhost(), serverTick);
        for (let n = reader.spawnedGhostCount(); n > 0; n--) {
            reader.readSpawnedGhost();
            const id = reader.ghostId;
            ghosts.requireUnknownGhost(id, serverTick);
            const prefabPath = ghosts.requirePrefabPath(reader.prefabIndex, serverTick);
            if (reader.hasPredictedSpawnKey && this.adoptPredictedSpawn(ghosts, prefabPath, id)) continue;
            ghosts.add(this.spawn(ghosts, id, prefabPath, serverTick, layout, commands));
        }
        for (let n = reader.fullStateCount(); n > 0; n--) {
            const componentCount = reader.readFullState();
            this.receiveFullState(ghosts.requireGhost(reader.ghostId, serverTick), componentCount, serverTick, layout);
        }
        for (let n = reader.deltaCount(); n > 0; n--) {
            const ghost = ghosts.requireGhost(reader.readDeltaGhostId(), serverTick);
            ghost.beginState(serverTick);
            reader.readGhostDelta(layout, ghost.carried, ghost.wire);
        }
        reader.finish();
        ghosts.recordNewestServerTick(serverTick);
        this.appendSamples(ghosts, serverTick, layout);
        ghosts.settleOwnerPredictedModes(layout, commands);
    }

    private receiveFullState(ghost: ClientGhost, componentCount: number, serverTick: number, layout: ReplicationLayout): void {
        const reader = this.reader;
        ghost.beginState(serverTick);
        ghost.clearComponents();
        let previousIndex = NO_COMPONENT_INDEX;
        for (let c = componentCount; c > 0; c--) {
            const component = reader.readComponentLayout(layout);
            if (component.index <= previousIndex) {
                throw reader.malformed(`lists ${component.schema.name} out of layout order in the full state of ghost ${ghost.id}`);
            }
            previousIndex = component.index;
            reader.readComponentWire(component, ghost.wire);
            ghost.carry(component.index);
        }
    }

    private appendSamples(ghosts: ClientGhosts, serverTick: number, layout: ReplicationLayout): void {
        const list = ghosts.ghosts, components = layout.components, values = this.values, receivedStates = this.receivedStates;
        for (let i = 0; i < list.length; i++) {
            const ghost = list[i];
            if (!ghost.isSpawned || ghost.componentCount === NO_COMPONENTS || ghost.despawnTick !== NO_DESPAWN_TICK) continue;
            const state = ++this.state;
            for (let c = 0; c < components.length; c++) {
                if (!ghost.carries(c)) continue;
                wireToReplicatedSlots(components[c], ghost.wire, values);
                receivedStates[c] = state;
            }
            const samples = ghost.samples ??= new GhostSamples(components.length);
            samples.append(serverTick, layout, values, this.valueOffsets, receivedStates, state);
        }
    }

    private adoptPredictedSpawn(ghosts: ClientGhosts, prefabPath: string, id: number): boolean {
        const reader = this.reader;
        const ghost = ghosts.adoptPredictedSpawn(prefabPath, reader.predictedSpawnTick, reader.predictedSpawnOrdinal, id);
        if (ghost === undefined) return false;
        const entities = this.entityManager;
        if (entities.exists(ghost.root)) entities.setComponent(ghost.root, new NetworkId(id));
        return true;
    }

    private spawn(ghosts: ClientGhosts, id: number, prefabPath: string, serverTick: number, layout: ReplicationLayout, commands: EntityCommandBuffer): ClientGhost {
        const prefab = this.compiledPrefabOrUndefined(ghosts, prefabPath);
        if (prefab === undefined) return unspawnedGhost(id, prefabPath, serverTick, layout);
        const spawner = this.world.resources.get(PrefabSpawner);
        const isOwnerPredicted = spawner.templateOf(prefab).rootComponentDefaults(Ghost)?.mode === GhostMode.OwnerPredicted;
        const spawned = spawner.spawn(commands, prefab);
        const entities = spawned.entities, root = spawned.root, records = prefab.document.entities;
        const enabledEntities: Entity[] = [];
        for (let i = 0; i < entities.length; i++) {
            commands.setEnabledState(entities[i], DISABLED);
            if (records[i].enabled) enabledEntities.push(entities[i]);
        }
        commands.addComponents(root, [new NetworkId(id), new MovedOutsidePhysics()]);
        const ghost = new ClientGhost(id, prefabPath, serverTick, root, entities, enabledEntities, isOwnerPredicted, layout);
        if (!isOwnerPredicted) ghost.interpolate(commands);
        return ghost;
    }

    private compiledPrefabOrUndefined(ghosts: ClientGhosts, prefabPath: string): PrefabAsset | undefined {
        const resources = this.world.resources;
        const dataAssets = resources.tryGet(DataAssets), spawner = resources.tryGet(PrefabSpawner);
        if (dataAssets === undefined || spawner === undefined) {
            this.reportUnspawnable(ghosts, prefabPath, NO_PREFAB_LOADER_REASON);
            return undefined;
        }
        try {
            const prefab = dataAssets.assets.loadPrefab(prefabPath);
            spawner.templateOf(prefab);
            return prefab;
        } catch (error) {
            this.reportUnspawnable(ghosts, prefabPath, describeError(error));
            return undefined;
        }
    }

    private reportUnspawnable(ghosts: ClientGhosts, prefabPath: string, reason: string): void {
        if (ghosts.wasUnspawnableReported(prefabPath)) return;
        ghosts.markUnspawnableReported(prefabPath);
        console.error(`GhostReceiveSystem: ghosts of the prefab ${prefabPath} are not shown, because it could not be loaded: ${reason}`);
    }
}
