import {World} from "../core";
import type {Entity} from "../core";
import type {ComponentSchemaRegistry} from "../scene/componentSchemaRegistry";
import type {SceneAssetLoader} from "../scene/sceneAssets";
import {deserializeInto} from "../scene/sceneDeserialization";
import {parseSceneDocument} from "../scene/sceneDocument";
import type {SceneDocument} from "../scene/sceneDocument";
import {sceneEntitiesInCreationOrder} from "../scene/sceneEntityRows";
import {serializeWorld} from "../scene/sceneSerialization";
import {MemoryPlatform} from "./memoryPlatform";

export interface WorldRoundTrip {
    readonly saved: SceneDocument;
    readonly loaded: World;
    readonly entities: readonly Entity[];
}

export function savedAndLoaded(registry: ComponentSchemaRegistry, build: (world: World) => void): WorldRoundTrip {
    const source = new World({platform: new MemoryPlatform()}), loaded = new World({platform: new MemoryPlatform()});
    build(source);
    const saved = serializeWorld(source, registry).document;
    const {entities} = deserializeInto(loaded, registry, parseSceneDocument(JSON.stringify(saved)));
    if (JSON.stringify(serializeWorld(loaded, registry).document) !== JSON.stringify(saved)) throw new Error("the loaded world saves another document than the one it was loaded from");
    return {saved, loaded, entities};
}

export function carryWorldOver(registry: ComponentSchemaRegistry, from: World, to: World, assets?: SceneAssetLoader): void {
    const {document} = serializeWorld(from, registry);
    for (const entity of sceneEntitiesInCreationOrder(to)) to.entityManager.destroyEntity(entity);
    deserializeInto(to, registry, document, {assets});
}
