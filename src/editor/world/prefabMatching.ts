import {isSceneJsonObject} from "../../engine/scene";
import type {SceneDocument, SceneEntityRecord} from "../../engine/scene";
import {documentTree} from "./prefabDocumentTree";
import type {DocumentTree} from "./prefabDocumentTree";

export const PREFAB_INSTANCE_COMPONENT_NAME = "PrefabInstance";

const SOURCE_PATH_KEY = "sourcePath";
const ENTITIES_KEY = "entities";
const OVERRIDES_KEY = "overrides";

export interface ListedEntity {
    readonly entityIdOrNull: number | null;
    readonly prefabId: number;
}

export interface PrefabMatch {
    readonly prefabTree: DocumentTree;
    readonly instanceTree: DocumentTree;
    readonly instanceIndexOf: ReadonlyMap<number, number>;
    readonly prefabIndexOf: ReadonlyMap<number, number>;
    readonly listedPrefabIds: ReadonlySet<number>;
    readonly leftoverPrefabIdOf: ReadonlyMap<number, number>;
}

export function listedEntitiesOf(record: SceneEntityRecord): ListedEntity[] {
    const listed = record.components[PREFAB_INSTANCE_COMPONENT_NAME]?.[ENTITIES_KEY];
    if (!Array.isArray(listed)) return [];
    return listed.flatMap(entry => {
        if (!isSceneJsonObject(entry) || typeof entry.id !== "number") return [];
        return [{entityIdOrNull: typeof entry.entity === "number" ? entry.entity : null, prefabId: entry.id}];
    });
}

export function prefabPathsIn(document: SceneDocument): string[] {
    const paths = document.entities.map(record => record.components[PREFAB_INSTANCE_COMPONENT_NAME]?.[SOURCE_PATH_KEY]);
    return [...new Set(paths.filter((path): path is string => typeof path === "string"))];
}

export function overridesRecordedIn(record: SceneEntityRecord): string[] {
    const recorded = record.components[PREFAB_INSTANCE_COMPONENT_NAME]?.[OVERRIDES_KEY];
    return Array.isArray(recorded) ? recorded.filter((path): path is string => typeof path === "string") : [];
}

export function matchPrefabEntities(prefab: SceneDocument, instance: SceneDocument, prefabTree: DocumentTree = documentTree(prefab)): PrefabMatch {
    const instanceTree = documentTree(instance);
    const prefabRoot = prefabTree.roots[0], instanceRoot = instanceTree.roots[0];
    const instanceIndexOf = new Map<number, number>([[prefabRoot, instanceRoot]]);
    const prefabIndexOf = new Map<number, number>([[instanceRoot, prefabRoot]]);
    const pair = (prefabId: number | null, entityIdOrNull: number | null | undefined): void => {
        const prefabIndex = prefabId === null ? undefined : prefabTree.indexById.get(prefabId);
        const instanceIndex = entityIdOrNull === null || entityIdOrNull === undefined ? undefined : instanceTree.indexById.get(entityIdOrNull);
        if (prefabIndex === undefined || instanceIndex === undefined || instanceIndexOf.has(prefabIndex) || prefabIndexOf.has(instanceIndex)) return;
        instanceIndexOf.set(prefabIndex, instanceIndex);
        prefabIndexOf.set(instanceIndex, prefabIndex);
    };

    const listed = listedEntitiesOf(instance.entities[instanceRoot]);
    for (const {entityIdOrNull, prefabId} of listed) pair(prefabId, entityIdOrNull);
    for (const [prefabIndex, instanceIndex] of instanceIndexOf) {
        if (prefabIndex === prefabRoot) continue;
        const nested = new Map(listedEntitiesOf(instance.entities[instanceIndex]).map(entry => [entry.prefabId, entry.entityIdOrNull]));
        for (const entry of listedEntitiesOf(prefab.entities[prefabIndex])) pair(entry.entityIdOrNull, nested.get(entry.prefabId));
    }

    const leftoverPrefabIdOf = new Map<number, number>();
    for (const {entityIdOrNull, prefabId} of listed) {
        const instanceIndex = entityIdOrNull === null ? undefined : instanceTree.indexById.get(entityIdOrNull);
        if (instanceIndex !== undefined && !prefabTree.indexById.has(prefabId) && !prefabIndexOf.has(instanceIndex)) leftoverPrefabIdOf.set(instanceIndex, prefabId);
    }
    return {prefabTree, instanceTree, instanceIndexOf, prefabIndexOf, listedPrefabIds: new Set(listed.map(entry => entry.prefabId)), leftoverPrefabIdOf};
}
