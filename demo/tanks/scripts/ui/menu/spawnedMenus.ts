import {commandBufferOf} from "@jsengine/engine/core";
import type {Component, ComponentCtor, Entity, World} from "@jsengine/engine/core";
import {PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import type {PrefabAsset, SpawnedPrefab} from "@jsengine/engine/scene";
import {TextColor} from "@jsengine/engine/rendering";
import {UiText} from "@jsengine/engine/ui";
import {TANKS_CONFIG_FILE} from "../../session";
import {TanksMenu, TanksMenuButton} from "./menuComponents";
import type {TanksMenuAction} from "./menuComponents";

export function spawnMenuPrefab(world: World, prefabOrNone: PrefabAsset | undefined, field: string): SpawnedPrefab {
    const prefab = requirePrefab(prefabOrNone, field, TANKS_CONFIG_FILE), spawner = world.resources.get(PrefabSpawner);
    if (spawner.templateOf(prefab).rootComponentDefaults(TanksMenu) === undefined) {
        throw new Error(`Prefab "${prefab.sourcePath}" (${field}) needs a TanksMenu on its root entity`);
    }
    return spawner.spawn(commandBufferOf(world), prefab);
}

export function destroyMenuEntities(world: World, entities: readonly Entity[]): void {
    const buffer = commandBufferOf(world), entityManager = world.entityManager;
    for (const entity of entities) {
        if (entityManager.exists(entity)) buffer.destroyEntity(entity);
    }
}

export function showMenuEntities(world: World, entities: readonly Entity[], marker: ComponentCtor<Component>, shown: boolean): void {
    const buffer = commandBufferOf(world), entityManager = world.entityManager;
    for (const entity of entities) {
        if (!entityManager.exists(entity) || entityManager.getComponent(entity, marker) === undefined) continue;
        if (entityManager.isEnabled(entity) !== shown) buffer.setEnabledState(entity, shown);
    }
}

export function showMenuText(world: World, entities: readonly Entity[], marker: ComponentCtor<Component>, text: string, rgb: number): void {
    const entityManager = world.entityManager, foreground = TextColor.packedRgb(rgb);
    for (const entity of entities) {
        if (!entityManager.exists(entity) || entityManager.getComponent(entity, marker) === undefined) continue;
        const label = entityManager.getComponent<UiText>(entity, UiText);
        if (label === undefined) continue;
        if (label.text !== text) label.text = text;
        if (label.foreground !== foreground) label.foreground = foreground;
    }
}

export function showMenuButtonText(world: World, entities: readonly Entity[], action: TanksMenuAction, text: string): void {
    const entityManager = world.entityManager;
    for (const entity of entities) {
        if (!entityManager.exists(entity) || entityManager.getComponent<TanksMenuButton>(entity, TanksMenuButton)?.action !== action) continue;
        const label = entityManager.getComponent<UiText>(entity, UiText);
        if (label !== undefined && label.text !== text) label.text = text;
    }
}
