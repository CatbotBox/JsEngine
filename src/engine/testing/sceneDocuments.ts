import {DATA_ASSET_FORMAT, DATA_ASSET_VERSION} from "../scene/dataAssetDocument";
import {FIRST_SCENE_ENTITY_ID, parseSceneDocument, SCENE_DOCUMENT_FORMAT, SCENE_DOCUMENT_VERSION} from "../scene/sceneDocument";
import type {SceneDocument, SceneEntityRecord, SceneFieldValues} from "../scene/sceneDocument";

export function sceneOf(...entities: readonly Partial<SceneEntityRecord>[]): SceneDocument {
    return parseSceneDocument({
        format: SCENE_DOCUMENT_FORMAT,
        version: SCENE_DOCUMENT_VERSION,
        entities: entities.map((entity, index) => ({id: index + FIRST_SCENE_ENTITY_ID, ...entity})),
    });
}

export function sceneText(...entities: readonly Partial<SceneEntityRecord>[]): string {
    return JSON.stringify(sceneOf(...entities));
}

export function dataAssetText(type: string, fields: SceneFieldValues): string {
    return JSON.stringify({format: DATA_ASSET_FORMAT, version: DATA_ASSET_VERSION, type, fields});
}
