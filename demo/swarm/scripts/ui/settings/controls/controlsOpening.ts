import {commandBufferOf} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import {PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import type {PrefabAsset} from "@jsengine/engine/scene";
import {UiModal} from "@jsengine/engine/ui";
import {SwarmConfig} from "../../../../generated/resources";
import {SWARM_CONFIG_FILE} from "../../../session";

const CONTROLS_PREFAB_FIELD = "SwarmConfig.menu.controls.prefab";
const PROMPT_PREFAB_FIELD = "SwarmConfig.menu.controls.promptPrefab";

function spawnModal(world: World, asset: PrefabAsset | undefined, field: string): Entity {
    const prefab = requirePrefab(asset, field, SWARM_CONFIG_FILE), spawner = world.resources.get(PrefabSpawner);
    if (spawner.templateOf(prefab).rootComponentDefaults(UiModal) === undefined) {
        throw new Error(`Prefab "${prefab.sourcePath}" (${field}) needs a UiModal on its root entity`);
    }
    return spawner.spawn(commandBufferOf(world), prefab).root;
}

export function openControlsMenu(world: World): void {
    spawnModal(world, world.resources.get(SwarmConfig).menu.controls.prefab, CONTROLS_PREFAB_FIELD);
}

export function openControlPrompt(world: World): Entity {
    return spawnModal(world, world.resources.get(SwarmConfig).menu.controls.promptPrefab, PROMPT_PREFAB_FIELD);
}
