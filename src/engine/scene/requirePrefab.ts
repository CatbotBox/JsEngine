import type {PrefabAsset} from "./prefabAsset";

export function requirePrefab(prefab: PrefabAsset | undefined, field: string, file: string): PrefabAsset {
    if (prefab === undefined) throw new Error(`${field} names no prefab: set it in ${file}`);
    return prefab;
}
