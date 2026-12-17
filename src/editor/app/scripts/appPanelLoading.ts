import type {Entity, World} from "@jsengine/engine/core";
import {Camera, ScreenSize} from "@jsengine/engine/rendering";
import {ComponentSchemaRegistry, deserializeInto, parseSceneDocument, platformSceneAssetLoader, PrefabAsset, prefabSpawnerOf, registerEngineComponentSchemas, registerSchemaEntries} from "@jsengine/engine/scene";
import type {SchemaEntry} from "@jsengine/engine/scene";
import {UiList} from "@jsengine/engine/ui";
import {appPanelDocument} from "./appPanelDocument";
import {LOOK_ONLY_SCHEMA, LOOK_ROLE_SCHEMA, LOOK_SPACING_SCHEMA} from "./lookComponents";

export interface AppPanelList {
    readonly name: string;
    readonly rowPrefabPath: string;
    readonly rowPrefabDocument: unknown;
}

export interface AppPanelLoad {
    readonly panelName: string;
    readonly schemas: readonly SchemaEntry[];
    readonly list?: AppPanelList;
    readonly screenWidth: number;
    readonly screenHeight: number;
}

const UNNAMED = "";

export function appPanelRegistry(world: World, load: Omit<AppPanelLoad, "panelName" | "list">): ComponentSchemaRegistry {
    const entityManager = world.entityManager;
    const screenSize = entityManager.getComponent<ScreenSize>(entityManager.createEntity("camera", [new Camera()]), ScreenSize)!;
    screenSize.x = load.screenWidth;
    screenSize.y = load.screenHeight;
    const registry = new ComponentSchemaRegistry();
    registerEngineComponentSchemas(registry);
    registerSchemaEntries(registry, [...load.schemas, LOOK_ROLE_SCHEMA, LOOK_ONLY_SCHEMA, LOOK_SPACING_SCHEMA]);
    prefabSpawnerOf(world, registry, platformSceneAssetLoader({files: world.platform.files, inflate: world.platform.inflate}));
    return registry;
}

export function loadPanelInto(world: World, registry: ComponentSchemaRegistry, panelName: string, named: Map<string, Entity>): void {
    const document = appPanelDocument(panelName);
    const loaded = deserializeInto(world, registry, document);
    document.entities.forEach((entity, index) => named.set(entity.name ?? UNNAMED, loaded.entities[index]));
}

export function loadAppPanel(world: World, load: AppPanelLoad): ReadonlyMap<string, Entity> {
    const named = new Map<string, Entity>();
    loadPanelInto(world, appPanelRegistry(world, load), load.panelName, named);
    if (load.list === undefined) return named;
    const list = named.get(load.list.name);
    if (list === undefined) throw new Error(`The ${load.panelName} panel has no list named ${load.list.name}`);
    world.entityManager.getComponent<UiList>(list, UiList)!.rowPrefab = new PrefabAsset(load.list.rowPrefabPath, parseSceneDocument(load.list.rowPrefabDocument));
    return named;
}
