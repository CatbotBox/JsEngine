import type {Entity} from "../core/entity";
import type {EntityCommandBuffer} from "../core/entityCommandBuffer";
import {EntityCommandBufferSystem} from "../core/entityCommandBufferSystem";
import {NetworkRoles} from "../core/networkRoles";
import {System} from "../core/system";
import {ExternallyMoved} from "../motion/externallyMoved";
import {DataAssets} from "../scene/dataAssets";
import type {PrefabAsset} from "../scene/prefabAsset";
import {PrefabSpawner} from "../scene/prefabSpawner";
import {ClientGhost, ClientGhosts, unspawnedGhost} from "./clientGhosts";
import {GhostSamples} from "./ghostSamples";
import {NetworkClient} from "./networkClient";
import {NetworkId} from "./networkId";
import {MalformedNetworkMessageError} from "./networkMessages";
import {GHOST_RECEIVE_PRIORITY} from "./networkPriorities";
import type {ReplicationLayout} from "./replicationLayout";
import {SnapshotReader} from "./snapshotCodec";

const DISABLED = false;
const NO_STATE = 0;
const NO_PREFAB_LOADER_REASON = "this world has no DataAssets or PrefabSpawner resource; create a SceneManager first";

function describeError(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}

export class GhostReceiveSystem extends System {
    private readonly reader = new SnapshotReader();
    private valuesLayout: ReplicationLayout | undefined;
    private valueOffsets = new Int32Array(0);
    private values = new Float64Array(0);
    private receivedStates = new Float64Array(0);
    private state = NO_STATE;

    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    public override priority(): number {
        return GHOST_RECEIVE_PRIORITY;
    }

    protected override onCreate(): void {
        this.requireResourceForUpdate(NetworkClient);
    }

    public onUpdate(): void {
        const resources = this.world.resources;
        const client = resources.get(NetworkClient);
        const ghosts = resources.getOrCreate(ClientGhosts);
        const commands = this.world.getOrCreateSystem(EntityCommandBufferSystem).getEntityCommandBuffer();
        if (ghosts.connectionId !== client.connectionId) ghosts.reset(commands, client.connectionId);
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
        }
    }

    private useLayout(layout: ReplicationLayout): void {
        if (layout === this.valuesLayout) return;
        const components = layout.components;
        const offsets = new Int32Array(components.length);
        let slotCount = 0;
        for (let c = 0; c < components.length; c++) {
            offsets[c] = slotCount;
            slotCount += components[c].slotCount;
        }
        this.valuesLayout = layout;
        this.valueOffsets = offsets;
        this.values = new Float64Array(slotCount);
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
            ghosts.add(this.spawn(ghosts, id, ghosts.requirePrefabPath(reader.prefabIndex, serverTick), serverTick, commands));
        }
        for (let n = reader.ghostStateCount(); n > 0; n--) {
            const componentCount = reader.readGhostState();
            this.receiveState(ghosts.requireGhost(reader.ghostId, serverTick), componentCount, serverTick, layout);
        }
        reader.finish();
        ghosts.recordNewestServerTick(serverTick);
    }

    private receiveState(ghost: ClientGhost, componentCount: number, serverTick: number, layout: ReplicationLayout): void {
        const reader = this.reader, state = ++this.state;
        for (let c = componentCount; c > 0; c--) {
            const component = reader.readComponentLayout(layout);
            reader.readComponentSlots(component, this.values, this.valueOffsets[component.index]);
            this.receivedStates[component.index] = state;
        }
        if (!ghost.isSpawned) return;
        const samples = ghost.samples ??= new GhostSamples(layout.components.length);
        samples.append(serverTick, layout, this.values, this.valueOffsets, this.receivedStates, state);
    }

    private spawn(ghosts: ClientGhosts, id: number, prefabPath: string, serverTick: number, commands: EntityCommandBuffer): ClientGhost {
        const prefab = this.compiledPrefabOrUndefined(ghosts, prefabPath);
        if (prefab === undefined) return unspawnedGhost(id, prefabPath, serverTick);
        const spawned = this.world.resources.get(PrefabSpawner).spawn(commands, prefab);
        const entities = spawned.entities, root = spawned.root, records = prefab.document.entities;
        const enabledEntities: Entity[] = [];
        for (let i = 0; i < entities.length; i++) {
            commands.setEnabledState(entities[i], DISABLED);
            if (records[i].enabled) enabledEntities.push(entities[i]);
        }
        commands.addComponents(root, [new NetworkId(id), new ExternallyMoved()]);
        return new ClientGhost(id, prefabPath, serverTick, root, entities, enabledEntities);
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
