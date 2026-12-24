import type {Entity, World} from "../../engine/core";
import {ComponentType} from "../../engine/core/componentType";
import {
    instantiateDocument,
    nextEntityIdOf,
    nextIdAfter,
    PARENT_COMPONENT_NAME,
    PrefabInstance,
    PrefabInstanceEntity,
    sceneEntitiesInCreationOrder,
    serializeEntities,
    serializeEntityGroups,
    untrackedComponentOf,
    withNextEntityId,
    withoutSceneMembership,
} from "../../engine/scene";
import type {
    ComponentSchemaRegistry,
    InstantiatedDocument,
    SceneAssetLoader,
    SceneDocument,
    SceneEntityRecord,
    SceneFieldValues,
    SceneSaveOptions,
    SerializedScene,
} from "../../engine/scene";
import type {EditorPrefabEntity, PrefabOverridesResult} from "../editorProtocol";
import {entityPropertyPath} from "../model/prefabInstancePaths";
import {parentOf, requireSceneEntity} from "./entityInspection";
import {subtreeOf} from "./hierarchyEditing";
import {documentTree} from "./prefabDocumentTree";
import {PREFAB_INSTANCE_COMPONENT_NAME} from "./prefabMatching";
import {isOutdated} from "./prefabOutdated";
import {CHILDREN_ADDED_PROPERTY, diffPrefabOverrides, ROOT_DEFAULT_OVERRIDE_TYPES} from "./prefabOverrides";
import {PrefabSync} from "./prefabSync";
import type {PrefabSyncRequest, PrefabSyncResult} from "./prefabSync";
import {applyPresentationDerivations} from "./presentationDerivations";
import {uniqueRecordIds} from "./sceneRecordIds";

const SKIPPED_UNKNOWN_TYPES = "skip";
const REPORTED_SCHEMA_CHANGES = "report";

export interface SyncedPrefabInstance extends PrefabSyncResult {
    readonly root: Entity;
}

export interface UpdatedPrefabInstance extends SyncedPrefabInstance {
    readonly wasOutdated: boolean;
}

export interface AppliedPrefabInstance {
    readonly document: SceneDocument;
    readonly entities: readonly EditorPrefabEntity[];
}

export interface CheckedPrefabInstances {
    readonly outdated: readonly Entity[];
    readonly withoutIds: readonly Entity[];
}

interface OwnState {
    readonly document: SceneDocument;
    readonly recordedOverrides: readonly string[];
}

interface UnsyncedBase {
    readonly prefabOrNone: SceneDocument | undefined;
    readonly ownStateOrNone?: OwnState;
}

const UNKNOWN_BASE: UnsyncedBase = {prefabOrNone: undefined};
const NO_OVERRIDES: readonly string[] = [];
const NO_DOCUMENTS: readonly SceneDocument[] = [];
const DROPS_NO_ADDED_CHILDREN: PrefabSyncRequest["dropsChildrenAddedTo"] = () => false;

function withoutInstanceData(document: SceneDocument): SceneDocument {
    const root = documentTree(document).roots[0];
    const entities = withoutSceneMembership(document).entities.map((record, index): SceneEntityRecord => {
        if (index !== root) return record;
        const components = {...record.components};
        delete components[PREFAB_INSTANCE_COMPONENT_NAME];
        delete components[PARENT_COMPONENT_NAME];
        return {id: record.id, name: record.name, enabled: record.enabled, components};
    });
    return {format: document.format, version: document.version, entities};
}

function requireSingleRoot(document: SceneDocument): void {
    const roots = documentTree(document).roots.length;
    if (roots !== 1) throw new Error(`A prefab document needs exactly one root entity; this one has ${roots}`);
}

function sameDocument(first: SceneDocument, second: SceneDocument): boolean {
    return JSON.stringify(first) === JSON.stringify(second);
}

function lacksPrefabIds(instance: PrefabInstance): boolean {
    return instance.entities.length === 0;
}

export class PrefabLibrary {
    private readonly documents = new Map<string, SceneDocument>();
    private readonly earlierDocuments = new Map<string, readonly SceneDocument[]>();
    private readonly unsyncedBases = new Map<Entity, UnsyncedBase>();

    public constructor(public readonly world: World, public readonly registry: ComponentSchemaRegistry, public readonly assets: SceneAssetLoader) {
    }

    public knows(sourcePath: string): boolean {
        return this.documents.has(sourcePath);
    }

    public remember(sourcePath: string, document: SceneDocument): SceneDocument {
        const normalized = this.normalize(document);
        const replaced = this.documents.get(sourcePath);
        if (replaced !== undefined && !sameDocument(replaced, normalized)) {
            const older = this.earlierDocumentsOf(sourcePath).filter(earlier => !sameDocument(earlier, replaced));
            this.earlierDocuments.set(sourcePath, [replaced, ...older]);
        }
        this.documents.set(sourcePath, normalized);
        return normalized;
    }

    public rememberIfUnknown(sourcePath: string, document: SceneDocument): void {
        if (!this.knows(sourcePath)) this.remember(sourcePath, document);
    }

    public rememberUnlessOutdated(sourcePath: string, document: SceneDocument): Entity[] {
        const roots = this.instancesOf(sourcePath).filter(root => !lacksPrefabIds(this.requireInstance(root)));
        const outdated = this.outdatedOf(roots, this.normalize(document));
        if (outdated.length > 0) return outdated;
        this.remember(sourcePath, document);
        for (const root of roots) this.unsyncedBases.delete(root);
        return outdated;
    }

    private outdatedOf(roots: readonly Entity[], prefab: SceneDocument): Entity[] {
        const snapshots = this.snapshotsOf(roots);
        return roots.filter((_, index) => isOutdated(prefab, snapshots[index].document, this.registry));
    }

    public check(sourcePath: string, document: SceneDocument): CheckedPrefabInstances {
        const prefab = this.remember(sourcePath, document);
        const roots = this.instancesOf(sourcePath);
        const withoutIds = roots.filter(root => lacksPrefabIds(this.requireInstance(root)));
        const withIds = roots.filter(root => !withoutIds.includes(root));
        const outdated = this.outdatedOf(withIds, prefab);
        for (const root of withIds) this.unsyncedBases.delete(root);
        for (const root of outdated) this.unsyncedBases.set(root, UNKNOWN_BASE);
        return {outdated, withoutIds};
    }

    public keepEarlierVersionsOf(restored: readonly Entity[]): void {
        const instanceType = ComponentType.of(PrefabInstance);
        const instances = restored.flatMap(root => {
            const instance = untrackedComponentOf<PrefabInstance>(this.world, root, instanceType);
            return instance === undefined || lacksPrefabIds(instance) || !this.knows(instance.sourcePath) ? [] : [{root, instance}];
        });
        const snapshots = this.snapshotsOf(instances.map(({root}) => root));
        instances.forEach(({root, instance}, index) => {
            const follows = (prefab: SceneDocument) => !isOutdated(prefab, snapshots[index].document, this.registry);
            if (follows(this.requireDocument(instance.sourcePath))) return;
            const prefabOrNone = this.earlierDocumentsOf(instance.sourcePath).find(follows);
            const ownStateOrNone = prefabOrNone === undefined ? {document: this.asPrefab(root, instance).document, recordedOverrides: [...instance.overrides]} : undefined;
            this.unsyncedBases.set(root, {prefabOrNone, ownStateOrNone});
        });
    }

    public instantiate(document: SceneDocument, sourcePath: string, parent: Entity | null, siblingIndex: number | undefined): InstantiatedDocument {
        requireSingleRoot(document);
        this.remember(sourcePath, document);
        const created = instantiateDocument(this.world, this.registry, document, {
            assets: this.assets,
            parent,
            siblingIndex,
            unknownComponentTypes: SKIPPED_UNKNOWN_TYPES,
            schemaChanges: REPORTED_SCHEMA_CHANGES,
        });
        const root = created.roots[0];
        const listed = created.entities.map((entity, index) => new PrefabInstanceEntity(entity, document.entities[index].id));
        const entityManager = this.world.entityManager;
        const existing = entityManager.getComponent<PrefabInstance>(root, PrefabInstance);
        if (existing !== undefined) {
            existing.sourcePath = sourcePath;
            existing.overrides = [];
            existing.entities = listed;
        } else {
            entityManager.addComponent(root, new PrefabInstance(sourcePath, [], listed));
        }
        this.refresh([root]);
        return created;
    }

    public instanceRootsAround(entities: Iterable<Entity>): Set<Entity> {
        const roots = new Set<Entity>();
        const instanceType = ComponentType.of(PrefabInstance);
        for (const entity of entities) {
            const visited = new Set<Entity>();
            for (let current: Entity | undefined = entity; current !== undefined && !visited.has(current); current = parentOf(this.world, current)) {
                visited.add(current);
                if (!this.world.entityManager.exists(current)) break;
                if (untrackedComponentOf(this.world, current, instanceType) !== undefined) roots.add(current);
            }
        }
        return roots;
    }

    public refreshAround(entities: Iterable<Entity>): void {
        this.refresh(this.instanceRootsAround(entities));
    }

    public overridesOf(entity: Entity): PrefabOverridesResult {
        const instance = this.requireInstance(entity);
        return {
            sourcePath: instance.sourcePath,
            overrides: [...instance.overrides],
            entities: instance.entities.filter(listed => this.world.entityManager.exists(listed.entity)).map(({entity, id}) => ({entity, id})),
        };
    }

    public revert(entity: Entity, pathsOrAll: readonly string[] | undefined): SyncedPrefabInstance {
        const instance = this.requireInstance(entity);
        if (pathsOrAll !== undefined) this.requirePrefabIds(entity, instance);
        const base = this.unsyncedBases.get(entity)?.prefabOrNone;
        const prefab = base ?? this.requireDocument(instance.sourcePath);
        const reverted = new Set(pathsOrAll ?? instance.overrides);
        const synced = this.synced({
            root: entity,
            instance: this.snapshotsOf([entity])[0],
            prefab,
            previousPrefabOrNone: prefab,
            keptOverrides: new Set(pathsOrAll === undefined ? [] : instance.overrides.filter(path => !reverted.has(path))),
            dropsChildrenAddedTo: path => pathsOrAll === undefined || reverted.has(entityPropertyPath(path, CHILDREN_ADDED_PROPERTY)),
        });
        if (base === undefined) this.unsyncedBases.delete(entity);
        this.refreshWithin([entity]);
        return synced;
    }

    public apply(entity: Entity): AppliedPrefabInstance {
        const instance = this.requireInstance(entity);
        this.requirePrefabIds(entity, instance);
        applyPresentationDerivations(this.world);
        return this.asPrefab(entity, instance);
    }

    private asPrefab(entity: Entity, instance: PrefabInstance): AppliedPrefabInstance {
        const previous = this.documents.get(instance.sourcePath);
        const nextId = nextIdAfter(instance.entities.map(listed => listed.id), previous === undefined ? undefined : nextEntityIdOf(previous));
        const idByEntity = new Map(instance.entities.map(listed => [listed.entity, listed.id]));
        const saved = serializeEntities(this.world, this.registry, [entity], {recordIdsOf: entities => uniqueRecordIds(entities.map(member => idByEntity.get(member)), nextId)});
        const document = withNextEntityId(this.withRootOf(previous, withoutInstanceData(saved.document)), nextId);
        return {document, entities: saved.entities.map((member, index) => ({entity: member, id: document.entities[index].id}))};
    }

    public update(sourcePath: string, document: SceneDocument, scopedRootsOrAll?: readonly Entity[]): UpdatedPrefabInstance[] {
        requireSingleRoot(document);
        const exists = (root: Entity) => this.world.entityManager.exists(root);
        for (const root of [...this.unsyncedBases.keys()]) if (!exists(root)) this.unsyncedBases.delete(root);
        const previous = this.documents.get(sourcePath);
        const all = this.instancesOf(sourcePath);
        const roots = (scopedRootsOrAll ?? all).filter(root => !lacksPrefabIds(this.requireInstance(root)));
        const prefab = this.remember(sourcePath, document);
        if (previous !== undefined) {
            const scoped = new Set(roots);
            for (const root of all) if (!scoped.has(root) && !this.unsyncedBases.has(root)) this.unsyncedBases.set(root, {prefabOrNone: previous});
        }
        const snapshots = this.snapshotsOf(roots);
        const synced = roots.flatMap((root, index) => {
            if (!exists(root)) return [];
            const base = this.unsyncedBases.get(root);
            const previousPrefabOrNone = base === undefined ? previous : base.prefabOrNone;
            this.unsyncedBases.delete(root);
            const keptOverrides = new Set(this.requireInstance(root).overrides);
            const wasOutdated = isOutdated(prefab, snapshots[index].document, this.registry);
            return [{wasOutdated, ...this.synced({root, instance: snapshots[index], prefab, previousPrefabOrNone, keptOverrides, dropsChildrenAddedTo: DROPS_NO_ADDED_CHILDREN})}];
        });
        this.refreshWithin(synced.map(({root}) => root).filter(exists));
        return synced;
    }

    public instancesOf(sourcePath: string): Entity[] {
        const instanceType = ComponentType.of(PrefabInstance);
        return sceneEntitiesInCreationOrder(this.world).filter(entity =>
            untrackedComponentOf<PrefabInstance>(this.world, entity, instanceType)?.sourcePath === sourcePath);
    }

    private synced(request: PrefabSyncRequest): SyncedPrefabInstance {
        return {root: request.root, ...new PrefabSync(this, request).run()};
    }

    private refreshWithin(roots: readonly Entity[]): void {
        this.refreshAround(roots.flatMap(root => subtreeOf(this.world, root)));
    }

    private refresh(roots: Iterable<Entity>): void {
        const compared = [...roots].flatMap(root => {
            const instance = this.requireInstance(root);
            const base = this.unsyncedBases.get(root);
            const prefab = base === undefined ? this.documents.get(instance.sourcePath) : base.prefabOrNone ?? base.ownStateOrNone?.document;
            return prefab === undefined || lacksPrefabIds(instance) ? [] : [{root, instance, prefab, recorded: base?.ownStateOrNone?.recordedOverrides ?? NO_OVERRIDES}];
        });
        const snapshots = this.snapshotsOf(compared.map(({root}) => root));
        compared.forEach(({instance, prefab, recorded}, index) => {
            const overrides = [...new Set([...recorded, ...diffPrefabOverrides(prefab, snapshots[index].document, this.registry)])];
            const unchanged = overrides.length === instance.overrides.length && overrides.every((path, position) => path === instance.overrides[position]);
            if (!unchanged) instance.overrides = overrides;
        });
    }

    private snapshotsOf(roots: readonly Entity[]): SerializedScene[] {
        if (roots.length === 0) return [];
        applyPresentationDerivations(this.world);
        return serializeEntityGroups(this.world, this.registry, roots.map(root => [root]));
    }

    private withRootOf(previousOrNone: SceneDocument | undefined, document: SceneDocument): SceneDocument {
        if (previousOrNone === undefined) return document;
        const previousRoot = previousOrNone.entities[documentTree(previousOrNone).roots[0]];
        const rootIndex = documentTree(document).roots[0];
        const root = document.entities[rootIndex];
        const components: {[typeName: string]: SceneFieldValues} = {...root.components};
        for (const typeName of ROOT_DEFAULT_OVERRIDE_TYPES) {
            const kept = previousRoot.components[typeName];
            if (kept === undefined) delete components[typeName];
            else components[typeName] = kept;
        }
        const entities = [...document.entities];
        entities[rootIndex] = {id: root.id, name: previousRoot.name, enabled: root.enabled, components};
        return {...document, entities};
    }

    private requireInstance(entity: Entity): PrefabInstance {
        requireSceneEntity(this.world, entity);
        const instance = this.world.entityManager.getComponent<PrefabInstance>(entity, PrefabInstance);
        if (instance === undefined) throw new Error(`Entity ${entity} is not a prefab instance root (it has no PrefabInstance)`);
        return instance;
    }

    private requirePrefabIds(entity: Entity, instance: PrefabInstance): void {
        if (!lacksPrefabIds(instance)) return;
        throw new Error(`"${this.world.entityManager.nameOf(entity) ?? instance.sourcePath}" does not know which of its entities belong to ${instance.sourcePath}; revert it to the prefab or place it again`);
    }

    private earlierDocumentsOf(sourcePath: string): readonly SceneDocument[] {
        return this.earlierDocuments.get(sourcePath) ?? NO_DOCUMENTS;
    }

    private requireDocument(sourcePath: string): SceneDocument {
        const document = this.documents.get(sourcePath);
        if (document === undefined) throw new Error(`The prefab "${sourcePath}" is not loaded; instantiate it or send updatePrefabInstances first`);
        return document;
    }

    private normalize(document: SceneDocument): SceneDocument {
        requireSingleRoot(document);
        const created = instantiateDocument(this.world, this.registry, document, {
            assets: this.assets,
            unknownComponentTypes: SKIPPED_UNKNOWN_TYPES,
            schemaChanges: REPORTED_SCHEMA_CHANGES,
        });
        try {
            applyPresentationDerivations(this.world);
            const fileIdByEntity = new Map<Entity, number>();
            created.entities.forEach((normalizedEntity, index) => fileIdByEntity.set(normalizedEntity, document.entities[index].id));
            const keepingFileIds: SceneSaveOptions = {recordIdsOf: entities => uniqueRecordIds(entities.map(entity => fileIdByEntity.get(entity)))};
            return withNextEntityId(withoutInstanceData(serializeEntities(this.world, this.registry, created.roots, keepingFileIds).document), nextEntityIdOf(document));
        } finally {
            const entityManager = this.world.entityManager;
            for (const entity of created.entities) if (entityManager.exists(entity)) entityManager.destroyEntity(entity);
        }
    }
}
