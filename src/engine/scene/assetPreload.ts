import type {FileSource} from "../platform/platform";
import type {ComponentSchemaRegistry} from "./componentSchemaRegistry";
import {parseDataAssetDocument} from "./dataAssetDocument";
import {PREFAB_ASSET_TYPE_NAME} from "./fieldSchema";
import {assetReferencesOfFields, PRELOAD_FROM_ASSET_TYPE, sceneAssetPaths} from "./sceneAssetReferences";
import type {SceneAssetReference} from "./sceneAssetReferences";
import {parseSceneDocument} from "./sceneDocument";

export type AssetPreload = (paths: readonly string[]) => Promise<void>;

const PRELOADED_BY_DEFAULT = true;
const NO_SIDECAR_FILES: readonly string[] = [];

function referencedAssetsOf(reference: SceneAssetReference, registry: ComponentSchemaRegistry, files: FileSource): SceneAssetReference[] {
    try {
        return [...registry.assetType(reference.kind)?.referencedAssets?.(reference.path, files) ?? []];
    } catch {
        return [];
    }
}

function nestedAssetReferences(reference: SceneAssetReference, registry: ComponentSchemaRegistry, files: FileSource): SceneAssetReference[] {
    const isPrefab = reference.kind === PREFAB_ASSET_TYPE_NAME;
    const isDataAsset = registry.resourceByName(reference.kind) !== undefined;
    if (!isPrefab && !isDataAsset) return referencedAssetsOf(reference, registry, files);
    try {
        const text = files.readText(reference.path);
        if (isPrefab) return sceneAssetPaths(parseSceneDocument(text, reference.path), registry);
        const document = parseDataAssetDocument(text, reference.path);
        const schema = registry.resourceByName(document.type);
        return schema === undefined ? [] : assetReferencesOfFields(schema.fields, document.fields);
    } catch {
        return [];
    }
}

export function assetReferencePreloads(reference: SceneAssetReference, registry: ComponentSchemaRegistry, files: FileSource): boolean {
    return reference.preload ?? registry.assetType(reference.kind)?.preloadsByDefault?.(reference.path, files) ?? PRELOADED_BY_DEFAULT;
}

function unfetchedSidecarFiles(references: readonly SceneAssetReference[], registry: ComponentSchemaRegistry, files: FileSource, fetched: Set<string>): string[] {
    const sidecars: string[] = [];
    for (const reference of references) {
        if (reference.preload !== PRELOAD_FROM_ASSET_TYPE) continue;
        for (const path of registry.assetType(reference.kind)?.sidecarFiles?.(reference.path) ?? NO_SIDECAR_FILES) {
            if (fetched.has(path) || !files.exists(path)) continue;
            fetched.add(path);
            sidecars.push(path);
        }
    }
    return sidecars;
}

export async function preloadAssetReferences(
    references: readonly SceneAssetReference[],
    registry: ComponentSchemaRegistry,
    files: FileSource,
    preload: AssetPreload,
): Promise<void> {
    const preloaded = new Set<string>();
    const expanded = new Set<string>();
    let pending = references;
    while (pending.length > 0) {
        const sidecars = unfetchedSidecarFiles(pending, registry, files, preloaded);
        if (sidecars.length > 0) await preload(sidecars);
        const fresh: string[] = [];
        const expanding: SceneAssetReference[] = [];
        for (const reference of pending) {
            if (!assetReferencePreloads(reference, registry, files)) continue;
            if (!preloaded.has(reference.path)) {
                preloaded.add(reference.path);
                fresh.push(reference.path);
            }
            if (reference.loadOnDemand === true || expanded.has(reference.path)) continue;
            expanded.add(reference.path);
            expanding.push(reference);
        }
        if (fresh.length > 0) await preload(fresh);
        pending = expanding.flatMap(reference => nestedAssetReferences(reference, registry, files));
    }
}
