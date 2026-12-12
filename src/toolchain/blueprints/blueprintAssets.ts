import {AUDIO_CLIP_ASSET_TYPE, AUDIO_CLIP_ASSET_TYPE_NAME} from "../../engine/audio/audioClip";
import {EASE_CURVE_ASSET_TYPE, EASE_CURVE_ASSET_TYPE_NAME} from "../../engine/animation/easeCurveAssetType";
import {BLUEPRINT_ASSET_TYPES} from "../../engine/blueprints/blueprintValues";
import type {BlueprintAssetType} from "../../engine/blueprints/blueprintValues";
import {PREFAB_ASSET_TYPE_NAME} from "../../engine/scene/fieldSchema";
import {PREFAB_ASSET_TYPE} from "../../engine/scene/prefabAssetType";
import {documentPathsUnder} from "../projectDocuments";

const ASSET_FILE_SUFFIXES: Readonly<Record<BlueprintAssetType, readonly string[]>> = {
    [PREFAB_ASSET_TYPE_NAME]: PREFAB_ASSET_TYPE.fileSuffixes,
    [AUDIO_CLIP_ASSET_TYPE_NAME]: AUDIO_CLIP_ASSET_TYPE.fileSuffixes,
    [EASE_CURVE_ASSET_TYPE_NAME]: EASE_CURVE_ASSET_TYPE.fileSuffixes,
};

function assetTypeOfFile(path: string): BlueprintAssetType | undefined {
    const lower = path.toLowerCase();
    return BLUEPRINT_ASSET_TYPES.find(type => ASSET_FILE_SUFFIXES[type].some(suffix => lower.endsWith(suffix)));
}

export function blueprintAssetPaths(paths: Iterable<string>): ReadonlyMap<BlueprintAssetType, ReadonlySet<string>> {
    const byType = new Map<BlueprintAssetType, Set<string>>(BLUEPRINT_ASSET_TYPES.map(type => [type, new Set<string>()]));
    for (const path of paths) {
        const type = assetTypeOfFile(path);
        if (type !== undefined) byType.get(type)!.add(path);
    }
    return byType;
}

export function blueprintAssetPathsUnder(folder: string): ReadonlyMap<BlueprintAssetType, ReadonlySet<string>> {
    return blueprintAssetPaths(documentPathsUnder(folder, path => assetTypeOfFile(path) !== undefined));
}
