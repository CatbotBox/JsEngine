import {existsSync, readFileSync} from "fs";
import {join} from "path";
import {parseSceneDocument} from "../../engine/scene";
import type {ComponentSchemaRegistry, SceneDocument} from "../../engine/scene";
import {withEntityReferencesReplaced} from "./sceneEntityReferences";
import {subtreeIdsOf} from "./sceneSiblingOrder";

const OUTSIDE_REFERENCE = null;

export function readPrefabOrNone(projectFolder: string, sourcePath: string): SceneDocument | undefined {
    const path = join(projectFolder, sourcePath);
    if (!existsSync(path)) return undefined;
    try {
        return parseSceneDocument(readFileSync(path, "utf8"), sourcePath);
    } catch {
        return undefined;
    }
}

export function instanceDocument(registry: ComponentSchemaRegistry, document: SceneDocument, rootId: number): SceneDocument {
    const ids = subtreeIdsOf(document, rootId);
    const subtree: SceneDocument = {...document, entities: document.entities.filter(record => ids.has(record.id))};
    delete subtree.resources;
    return withEntityReferencesReplaced(registry, subtree, reference => ids.has(reference.id) ? reference.id : OUTSIDE_REFERENCE);
}
