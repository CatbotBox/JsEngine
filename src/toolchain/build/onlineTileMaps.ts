import {documentFileText} from "../../engine/scene/sceneDocument";

const SCENE_OR_PREFAB = /\.(scene|prefab)\.json$/;

interface TileMapJson {
    areas?: unknown[];
}

interface SceneJson {
    readonly entities?: readonly {readonly components?: {readonly TileMap?: TileMapJson, readonly NetworkTileMap?: object}}[];
}

export function textWithoutOnlineTilesOrNone(fileName: string, text: () => string): string | undefined {
    if (!SCENE_OR_PREFAB.test(fileName)) return undefined;
    const document = JSON.parse(text()) as SceneJson;
    let hasLeftOut = false;
    for (const {components} of document.entities ?? []) {
        if (components?.NetworkTileMap === undefined || components.TileMap?.areas === undefined || components.TileMap.areas.length === 0) continue;
        components.TileMap.areas = [];
        hasLeftOut = true;
    }
    return hasLeftOut ? documentFileText(document) : undefined;
}
