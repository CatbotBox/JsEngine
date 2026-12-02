import type {Resource} from "../core";
import type {ResourceCtor} from "../core/resource";
import {normalizePath} from "../platform/paths";
import type {MeshLoadOptions} from "../rendering/3d/mesh";
import {PrefabAsset} from "./prefabAsset";
import {parseSceneDocument} from "./sceneDocument";

export type SceneAssetKind = string;

export interface SceneAssetLoader {
    readonly loadOptions: MeshLoadOptions;

    loadCached<A>(kind: SceneAssetKind, path: string, load: () => A): A;

    loadPrefab(path: string): PrefabAsset;

    isPrefabLoaded(path: string): boolean;

    reloadPrefab(path: string): boolean;

    loadText(path: string): string;

    loadDataAsset<R extends Resource>(path: string, type: ResourceCtor<R>): R;
}

export interface DataAssetSource {
    load<R extends Resource>(path: string, type?: ResourceCtor<R>): R;
}

function cacheKey(kind: SceneAssetKind, path: string): string {
    return `${kind}:${path}`;
}

export function platformSceneAssetLoader(options: MeshLoadOptions, dataAssets?: DataAssetSource): SceneAssetLoader {
    const loaded = new Map<string, unknown>();
    const prefabs = new Map<string, PrefabAsset>();
    const loadedPrefabsAt = (path: string): PrefabAsset[] => {
        const key = normalizePath(path);
        return [...prefabs].filter(([loadedPath]) => normalizePath(loadedPath) === key).map(([, prefab]) => prefab);
    };
    return {
        loadOptions: options,
        loadCached<A>(kind: SceneAssetKind, path: string, load: () => A): A {
            const key = cacheKey(kind, path);
            if (loaded.has(key)) return loaded.get(key) as A;
            const asset = load();
            loaded.set(key, asset);
            return asset;
        },
        loadPrefab(path: string): PrefabAsset {
            let prefab = prefabs.get(path);
            if (prefab === undefined) {
                prefab = new PrefabAsset(path, parseSceneDocument(options.files.readText(path), path));
                prefabs.set(path, prefab);
            }
            return prefab;
        },
        isPrefabLoaded(path: string): boolean {
            return loadedPrefabsAt(path).length > 0;
        },
        reloadPrefab(path: string): boolean {
            const reloaded = loadedPrefabsAt(path);
            if (reloaded.length === 0) return false;
            const document = parseSceneDocument(options.files.readText(path), path);
            for (const prefab of reloaded) prefab.replaceDocument(document);
            return true;
        },
        loadText(path: string): string {
            return options.files.readText(path);
        },
        loadDataAsset<R extends Resource>(path: string, type: ResourceCtor<R>): R {
            if (dataAssets === undefined) throw new Error(`Loading the data asset "${path}" needs a DataAssets resource; this asset loader has none`);
            return dataAssets.load(path, type);
        },
    };
}
