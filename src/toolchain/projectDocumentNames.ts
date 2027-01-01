import {SCENE_FILE_SUFFIX} from "../engine/project/projectManifest";
import {DATA_ASSET_FILE_SUFFIX} from "../engine/scene/dataAssetDocument";
import {PREFAB_FILE_SUFFIX} from "../engine/scene/fieldSchema";

export function isSceneOrPrefab(path: string): boolean {
    const lower = path.toLowerCase();
    return lower.endsWith(SCENE_FILE_SUFFIX) || lower.endsWith(PREFAB_FILE_SUFFIX);
}

export function isProjectDocument(path: string): boolean {
    return isSceneOrPrefab(path) || path.toLowerCase().endsWith(DATA_ASSET_FILE_SUFFIX);
}
