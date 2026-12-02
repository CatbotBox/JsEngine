import type {Entity, World} from "@jsengine/engine/core";
import {Camera, ScreenSize} from "@jsengine/engine/rendering";
import {ComponentSchemaRegistry, deserializeInto, parseSceneDocument, platformSceneAssetLoader, PrefabAsset, prefabSpawnerOf, registerEngineComponentSchemas, registerSchemaEntries} from "@jsengine/engine/scene";
import type {SchemaEntry} from "@jsengine/engine/scene";
import {UiList} from "@jsengine/engine/ui";
import {appPanelDocument} from "./appPanelDocument";

export interface AppPanelLoad {
    readonly panelName: string;
    readonly schemas: readonly SchemaEntry[];
    readonly listName: string;
    readonly rowPrefabPath: string;
    readonly rowPrefabDocument: unknown;
    readonly screenWidth: number;
    readonly screenHeight: number;
}

const UNNAMED = "";

export function loadAppPanel(world: World, load: AppPanelLoad): ReadonlyMap<string, Entity> {
    const entityManager = world.entityManager;
    const screenSize = entityManager.getComponent<ScreenSize>(entityManager.createEntity("camera", [new Camera()]), ScreenSize)!;
    screenSize.x = load.screenWidth;
    screenSize.y = load.screenHeight;
    const registry = new ComponentSchemaRegistry();
    registerEngineComponentSchemas(registry);
    registerSchemaEntries(registry, load.schemas);
    prefabSpawnerOf(world, registry, platformSceneAssetLoader({files: world.platform.files, inflate: world.platform.inflate}));
    const document = appPanelDocument(load.panelName);
    const loaded = deserializeInto(world, registry, document);
    const named = new Map<string, Entity>();
    document.entities.forEach((entity, index) => named.set(entity.name ?? UNNAMED, loaded.entities[index]));
    const list = named.get(load.listName);
    if (list === undefined) throw new Error(`The ${load.panelName} panel has no list named ${load.listName}`);
    entityManager.getComponent<UiList>(list, UiList)!.rowPrefab = new PrefabAsset(load.rowPrefabPath, parseSceneDocument(load.rowPrefabDocument));
    return named;
}
