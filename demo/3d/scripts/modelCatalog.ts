import type {World} from "@jsengine/engine/core";
import {AssetFiles} from "@jsengine/engine/project";
import {PARENT_COMPONENT_NAME, requirePrefab} from "@jsengine/engine/scene";
import type {PrefabAsset, PrefabSpawner, PrefabTemplate} from "@jsengine/engine/scene";
import type {ModelEntry} from "../generated/resources";

export const DEMO_3D_CONFIG_FILE = "assets/config.asset.json";

export type ModelLoadProgressListener = (loadedBytes: number, totalBytes: number) => void;

export interface Demo3dModelFiles {
    ready(prefab: PrefabAsset): boolean;
    fetch(prefab: PrefabAsset, onProgress: ModelLoadProgressListener): Promise<void>;
}

export function assetModelFiles(world: World, spawner: PrefabSpawner): Demo3dModelFiles | undefined {
    const files = world.resources.tryGet(AssetFiles)?.files;
    if (files === undefined) return undefined;
    const loaded = new Set<string>();
    return {
        ready: prefab => loaded.has(prefab.sourcePath),
        fetch: async (prefab, onProgress) => {
            await files.loadFetchingAsNeeded(() => spawner.templateOf(prefab), progress => onProgress(progress.loadedBytes, progress.totalBytes));
            loaded.add(prefab.sourcePath);
        },
    };
}

function prefabRootName(prefab: PrefabAsset): string {
    const root = prefab.document.entities.find(record => record.components[PARENT_COMPONENT_NAME] === undefined);
    return root?.name ?? prefab.sourcePath;
}

export class CatalogModel {
    public template: PrefabTemplate | undefined = undefined;

    public constructor(public readonly prefab: PrefabAsset, public readonly name: string, public readonly loadOnDemand: boolean) {
    }
}

export class ModelCatalog {
    private _models: CatalogModel[] = [];

    public constructor(private readonly spawner: PrefabSpawner, public readonly filesOrNone: Demo3dModelFiles | undefined) {
    }

    public get models(): readonly CatalogModel[] {
        return this._models;
    }

    public refresh(entries: readonly ModelEntry[]): void {
        this._models = entries.map((entry, index) => {
            const prefab = requirePrefab(entry.prefab, `Demo3dConfig.models[${index}].prefab`, DEMO_3D_CONFIG_FILE);
            const model = new CatalogModel(prefab, prefabRootName(prefab), entry.loadOnDemand);
            if (this.isReady(prefab)) model.template = this.spawner.templateOf(prefab);
            return model;
        });
    }

    public modelFrom(prefabPath: string): CatalogModel | undefined {
        return this._models.find(model => model.prefab.sourcePath === prefabPath);
    }

    public modelsLoadedUpFront(): CatalogModel[] {
        return this._models.filter(model => !model.loadOnDemand);
    }

    public loaded(prefabPath: string): CatalogModel | undefined {
        const model = this.modelFrom(prefabPath);
        if (model !== undefined) model.template ??= this.spawner.templateOf(model.prefab);
        return model;
    }

    private isReady(prefab: PrefabAsset): boolean {
        return this.filesOrNone?.ready(prefab) ?? true;
    }
}
