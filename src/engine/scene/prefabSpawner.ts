import {Resource} from "../core";
import type {World} from "../core";
import type {EntityWriteOptions} from "../core/entityWriteOptions";
import type {ComponentSchemaRegistry} from "./componentSchemaRegistry";
import type {PrefabAsset} from "./prefabAsset";
import {PrefabCompiler} from "./prefabCompiler";
import type {PrefabSpawnerSettings} from "./prefabCompiler";
import type {PrefabTemplate, SpawnedPrefab} from "./prefabTemplate";
import type {SceneAssetLoader} from "./sceneAssets";
import type {SceneDocument} from "./sceneDocument";

interface CompiledPrefab {
    readonly document: SceneDocument;
    readonly template: PrefabTemplate;
}

const NO_SETTINGS: PrefabSpawnerSettings = {};

export interface PrefabSourcePathReceiver {
    prefabSourcePath: string;
}

export class PrefabSpawner extends Resource {
    private readonly templates = new WeakMap<PrefabAsset, CompiledPrefab>();

    public constructor(
        public readonly registry: ComponentSchemaRegistry,
        private readonly assets: SceneAssetLoader,
        private readonly settings: PrefabSpawnerSettings = NO_SETTINGS,
    ) {
        super();
        const createdWithoutArguments = registry === undefined || assets === undefined;
        if (createdWithoutArguments) throw new Error("PrefabSpawner needs a schema registry and an asset loader; create it with prefabSpawnerOf(world, registry, assets)");
    }

    public templateOf(prefab: PrefabAsset): PrefabTemplate {
        const document = prefab.document;
        const compiled = this.templates.get(prefab);
        if (compiled !== undefined && compiled.document === document) return compiled.template;
        const template = new PrefabCompiler(this.registry, this.assets, prefab, this.settings).compile();
        this.templates.set(prefab, {document, template});
        return template;
    }

    public spawn(writer: EntityWriteOptions, prefab: PrefabAsset): SpawnedPrefab {
        return this.templateOf(prefab).spawn(writer);
    }
}

export function prefabSpawnerOf(world: World, registry: ComponentSchemaRegistry, assets: SceneAssetLoader, settings: PrefabSpawnerSettings = NO_SETTINGS): PrefabSpawner {
    return world.resources.tryGet(PrefabSpawner) ?? world.resources.insert(new PrefabSpawner(registry, assets, settings));
}
