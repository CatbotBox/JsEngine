import type {Entity} from "../core/entity";
import type {EntityWriteOptions} from "../core/entityWriteOptions";
import type {World} from "../core/world";
import {MovedOutsidePhysics} from "../motion/externallyMoved";
import type {PrefabAsset} from "../scene/prefabAsset";
import {PrefabSpawner} from "../scene/prefabSpawner";
import type {SpawnedPrefab} from "../scene/prefabTemplate";
import {ClientGhosts} from "./clientGhosts";
import {Ghost, GhostMode} from "./ghost";
import {GhostOwner} from "./ghostOwner";
import {NetworkClient, NetworkClientState} from "./networkClient";
import {NetworkId} from "./networkId";
import {PredictedGhost} from "./predictedGhost";
import {PredictionTick} from "./predictionTick";

function enabledEntitiesOf(spawned: SpawnedPrefab, prefab: PrefabAsset): Entity[] {
    const entities = spawned.entities, records = prefab.document.entities, enabled: Entity[] = [];
    for (let i = 0; i < entities.length; i++) {
        if (records[i].enabled) enabled.push(entities[i]);
    }
    return enabled;
}

export function spawnGhost(world: World, writer: EntityWriteOptions, prefab: PrefabAsset): SpawnedPrefab | undefined {
    const resources = world.resources;
    const template = resources.get(PrefabSpawner).templateOf(prefab);
    const settings = template.rootComponentDefaults(Ghost);
    if (settings === undefined) throw new Error(`spawnGhost: the prefab "${prefab.sourcePath}" has no Ghost on its root entity; spawn it with PrefabSpawner.spawn instead`);
    const client = resources.tryGet(NetworkClient);
    if (client === undefined || client.state !== NetworkClientState.Connected) {
        const spawned = template.spawn(writer);
        spawned.rootComponent(Ghost).spawnTick = world.time.tickCount;
        return spawned;
    }
    const prediction = resources.getOrCreate(PredictionTick);
    if (prediction.isResimulating || settings.mode !== GhostMode.OwnerPredicted) return undefined;
    const spawned = template.spawn(writer), tick = prediction.tick, root = spawned.root;
    spawned.rootComponent(Ghost).spawnTick = tick;
    const ghost = resources.getOrCreate(ClientGhosts).addPredictedSpawn(spawned.sourcePath, tick, root, spawned.entities, enabledEntitiesOf(spawned, prefab), client.replicationLayout);
    writer.addComponents(root, [new NetworkId(ghost.id), new PredictedGhost(), new MovedOutsidePhysics()]);
    return spawned;
}

export function spawnGhostOwnedLike(world: World, writer: EntityWriteOptions, prefab: PrefabAsset, spawner: Entity): SpawnedPrefab | undefined {
    const spawned = spawnGhost(world, writer, prefab);
    const owner = world.entityManager.getComponent<GhostOwner>(spawner, GhostOwner);
    if (spawned === undefined || owner === undefined) return spawned;
    if (world.resources.get(PrefabSpawner).templateOf(prefab).rootComponentDefaults(GhostOwner) !== undefined) spawned.rootComponent(GhostOwner).connectionId = owner.connectionId;
    return spawned;
}
