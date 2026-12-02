import {describe, expect, test} from "../testing/harness";
import {World} from "../core";
import {ComponentSchemaRegistry} from "../scene/componentSchemaRegistry";
import {registerEngineComponentSchemas} from "../scene/engineComponentSchemas";
import {PrefabAsset} from "../scene/prefabAsset";
import {prefabSpawnerOf} from "../scene/prefabSpawner";
import {platformSceneAssetLoader} from "../scene/sceneAssets";
import {FIRST_SCENE_ENTITY_ID, parseSceneDocument, SCENE_DOCUMENT_FORMAT, SCENE_DOCUMENT_VERSION} from "../scene/sceneDocument";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {Ghost, GhostMode, NO_PREFAB_SOURCE_PATH} from "./ghost";

const SHIP_PATH = "prefabs/ship.prefab.json";

describe("Ghost", () => {
    test("a ghost spawned from a prefab carries the prefab's path, and a created one has none", () => {
        const world = new World({platform: new MemoryPlatform()});
        const registry = new ComponentSchemaRegistry();
        registerEngineComponentSchemas(registry);
        const spawner = prefabSpawnerOf(world, registry, platformSceneAssetLoader({files: world.platform.files, inflate: world.platform.inflate}));
        const document = parseSceneDocument({format: SCENE_DOCUMENT_FORMAT, version: SCENE_DOCUMENT_VERSION, entities: [
            {id: FIRST_SCENE_ENTITY_ID, name: "ship", enabled: true, components: {Ghost: {mode: "Interpolated"}, LocalPosition: {xyz: [0, 0, 0]}}},
        ]});
        const ghost = spawner.spawn(world.entityManager, new PrefabAsset(SHIP_PATH, document)).rootComponent(Ghost);
        expect(ghost.prefabSourcePath).toBe(SHIP_PATH);
        expect(ghost.mode).toBe(GhostMode.Interpolated);
        expect(new Ghost().prefabSourcePath).toBe(NO_PREFAB_SOURCE_PATH);
    });
});
