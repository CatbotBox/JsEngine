import {existsSync, readFileSync} from "fs";
import {join} from "path";
import {PrefabInstance} from "../../engine/scene/prefabInstance";
import {ComponentType} from "../../engine/core/componentType";
import {parseSceneDocument} from "../../engine/scene";
import type {ComponentSchemaRegistry, SceneDocument, SceneEntityRecord} from "../../engine/scene";
import {listedEntitiesOf} from "../../editor/world/prefabMatching";
import {diffPrefabOverrides} from "../../editor/world/prefabOverrides";
import {withEntityReferencesReplaced} from "./sceneEntityReferences";
import {parentIdOf} from "./sceneEntities";
import {subtreeIdsOf} from "./sceneSiblingOrder";

const SOURCE_PATH_KEY: keyof PrefabInstance = "sourcePath";
const OVERRIDES_KEY: keyof PrefabInstance = "overrides";
const OUTSIDE_REFERENCE = null;

function readPrefabOrNone(projectFolder: string, sourcePath: string): SceneDocument | undefined {
    const path = join(projectFolder, sourcePath);
    if (!existsSync(path)) return undefined;
    try {
        return parseSceneDocument(readFileSync(path, "utf8"), sourcePath);
    } catch {
        return undefined;
    }
}

export class PrefabOverrideRefresh {
    private readonly instanceTypeName: string | undefined;

    public constructor(private readonly registry: ComponentSchemaRegistry, private readonly projectFolder: string) {
        this.instanceTypeName = registry.byType(ComponentType.of(PrefabInstance))?.name;
    }

    public refreshedAround(document: SceneDocument, touchedIds: Iterable<number>): SceneDocument {
        let refreshed = document;
        for (const rootId of this.instanceRootsAround(document, touchedIds)) refreshed = this.refreshed(refreshed, rootId);
        return refreshed;
    }

    private instanceRootsAround(document: SceneDocument, touchedIds: Iterable<number>): Set<number> {
        const typeName = this.instanceTypeName;
        const roots = new Set<number>();
        if (typeName === undefined) return roots;
        const byId = new Map(document.entities.map(record => [record.id, record]));
        for (const touched of touchedIds) {
            const visited = new Set<number>();
            for (let record = byId.get(touched); record !== undefined && !visited.has(record.id); record = byId.get(parentIdOf(record) ?? Number.NaN)) {
                visited.add(record.id);
                if (record.components[typeName] !== undefined) roots.add(record.id);
            }
        }
        return roots;
    }

    private refreshed(document: SceneDocument, rootId: number): SceneDocument {
        const typeName = this.instanceTypeName!;
        const root = document.entities.find(record => record.id === rootId)!;
        const instance = root.components[typeName];
        const sourcePath = instance[SOURCE_PATH_KEY];
        if (typeof sourcePath !== "string" || listedEntitiesOf(root).length === 0) return document;
        const prefab = readPrefabOrNone(this.projectFolder, sourcePath);
        if (prefab === undefined) return document;
        const overrides = diffPrefabOverrides(prefab, this.instanceDocument(document, rootId), this.registry);
        const previous = instance[OVERRIDES_KEY];
        if (Array.isArray(previous) && previous.length === overrides.length && previous.every((path, index) => path === overrides[index])) return document;
        const updated: SceneEntityRecord = {...root, components: {...root.components, [typeName]: {...instance, [OVERRIDES_KEY]: overrides}}};
        return {...document, entities: document.entities.map(record => record.id === rootId ? updated : record)};
    }

    private instanceDocument(document: SceneDocument, rootId: number): SceneDocument {
        const ids = subtreeIdsOf(document, rootId);
        const subtree: SceneDocument = {...document, entities: document.entities.filter(record => ids.has(record.id))};
        delete subtree.resources;
        return withEntityReferencesReplaced(this.registry, subtree, reference => ids.has(reference.id) ? reference.id : OUTSIDE_REFERENCE);
    }
}
