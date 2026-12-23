import {readFileSync} from "fs";
import {join} from "path";
import {parseSceneDocument} from "../../engine/scene";
import type {ComponentSchemaRegistry, SceneDocument} from "../../engine/scene";
import {listedEntitiesOf, prefabPathsIn} from "../../editor/world/prefabMatching";
import {isOutdated} from "../../editor/world/prefabOutdated";
import {documentPathsUnder, isSceneOrPrefab} from "../projectDocuments";
import {instanceDocument, readPrefabOrNone} from "./prefabInstanceDocuments";

const PATH_SEPARATOR = ", ";

function holdsOutdatedInstance(document: SceneDocument, prefabOf: (sourcePath: string) => SceneDocument | undefined, registry: ComponentSchemaRegistry): boolean {
    return document.entities.some(record => {
        const [sourcePath] = prefabPathsIn({...document, entities: [record]});
        const prefab = sourcePath === undefined || listedEntitiesOf(record).length === 0 ? undefined : prefabOf(sourcePath);
        return prefab !== undefined && isOutdated(prefab, instanceDocument(registry, document, record.id), registry);
    });
}

export function outdatedScenesIn(projectFolder: string, registry: ComponentSchemaRegistry): string[] {
    const prefabs = new Map<string, SceneDocument | undefined>();
    const prefabOf = (sourcePath: string): SceneDocument | undefined => {
        if (!prefabs.has(sourcePath)) prefabs.set(sourcePath, readPrefabOrNone(projectFolder, sourcePath));
        return prefabs.get(sourcePath);
    };
    return documentPathsUnder(projectFolder, isSceneOrPrefab).filter(path =>
        holdsOutdatedInstance(parseSceneDocument(readFileSync(join(projectFolder, path), "utf8"), path), prefabOf, registry));
}

export function outdatedScenesWarnings(paths: readonly string[]): string[] {
    return paths.length === 0 ? [] : [`these scenes still show older versions of their prefabs, and so does the build: ${paths.join(PATH_SEPARATOR)}; open and save them in the editor`];
}
