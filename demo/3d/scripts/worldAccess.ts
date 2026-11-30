import {EntityCommandBufferSystem} from "@jsengine/engine/core";
import type {EntityCommandBuffer, World} from "@jsengine/engine/core";
import {PrefabSpawner} from "@jsengine/engine/scene";

export const DEMO_NAME = "The 3D demo";

export const INCLUDING_DISABLED = {includeDisabled: true} as const;
export const ENTITIES_INCLUDING_DISABLED = {includeEntity: true, includeDisabled: true} as const;

export function commandBufferOf(world: World): EntityCommandBuffer {
    return world.getOrCreateSystem(EntityCommandBufferSystem).getEntityCommandBuffer();
}

export function requirePrefabSpawner(world: World): PrefabSpawner {
    const spawner = world.resources.tryGet(PrefabSpawner);
    if (spawner === undefined) throw new Error(`${DEMO_NAME} spawns model prefabs through a PrefabSpawner: start it with startGame, whose SceneManager creates one`);
    return spawner;
}
