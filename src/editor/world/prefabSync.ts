import type {Component, Entity, World} from "../../engine/core";
import {ComponentType} from "../../engine/core/componentType";
import {NULL_ENTITY} from "../../engine/core/entity";
import {getOwner} from "../../engine/core/ownership";
import {setParent} from "../../engine/translation/hierarchy";
import {
    assignFieldValue,
    authoredOrDefaultJson,
    childEntitiesOf,
    decodeFieldValue,
    encodeFieldValue,
    instantiateDocument,
    isEntityField,
    PARENT_COMPONENT_NAME,
    PARENT_ENTITY_KEY,
    PrefabInstance,
    PrefabInstanceEntity,
    sceneJsonEquals,
} from "../../engine/scene";
import type {
    ComponentSchema,
    ComponentSchemaRegistry,
    FieldDecodeContext,
    FieldEncodeContext,
    SceneAssetLoader,
    SceneDocument,
    SceneFieldValues,
    SerializedScene,
} from "../../engine/scene";
import {componentOverridePath, entityPropertyPath, fieldOverridePath, prefabIdInPath, propertyInPath, ROOT_ENTITY_PATH} from "../model/prefabInstancePaths";
import {isSceneEntityHandle, parentOf} from "./entityInspection";
import {destroyWithDescendants, renameEntity, setEntityEnabled} from "./entityEditing";
import {documentTree, indicesParentsFirst, parentIdOf, prefabEntityPath, withoutParent} from "./prefabDocumentTree";
import type {DocumentTree} from "./prefabDocumentTree";
import {listedEntitiesOf, matchPrefabEntities} from "./prefabMatching";
import {CHILDREN_ADDED_PROPERTY, ENTITY_ENABLED_PROPERTY, ENTITY_NAME_PROPERTY, ENTITY_REMOVED_PROPERTY, isComparedComponent} from "./prefabOverrides";

const SKIPPED_UNKNOWN_TYPES = "skip";
const PARENT_OVERRIDE = `${PARENT_COMPONENT_NAME}.${PARENT_ENTITY_KEY}`;

export interface PrefabSyncTools {
    readonly world: World;
    readonly registry: ComponentSchemaRegistry;
    readonly assets: SceneAssetLoader;
}

export interface PrefabSyncRequest {
    readonly root: Entity;
    readonly instance: SerializedScene;
    readonly prefab: SceneDocument;
    readonly previousPrefabOrNone: SceneDocument | undefined;
    readonly keptOverrides: ReadonlySet<string>;
    readonly dropsChildrenAddedTo: (entityPath: string) => boolean;
}

export interface DroppedPrefabEntity {
    readonly entityName: string | undefined;
    readonly overrides: readonly string[];
    readonly addedChildNames: readonly (string | undefined)[];
}

export interface PrefabSyncResult {
    readonly created: readonly Entity[];
    readonly dropped: readonly DroppedPrefabEntity[];
    readonly movedBack: readonly (string | undefined)[];
    readonly ownOrderLost: boolean;
}

function ignore(): void {
}

function fieldsOf(component: Component): Record<string, unknown> {
    return component as unknown as Record<string, unknown>;
}

function sameOrder<T>(a: readonly T[], b: readonly T[]): boolean {
    return a.length === b.length && a.every((element, index) => element === b[index]);
}

function liveChildrenInOrder(world: World, parent: Entity): Entity[] {
    return childEntitiesOf(world, parent).filter(child => isSceneEntityHandle(world, child) && parentOf(world, child) === parent);
}

export class PrefabSync {
    private readonly world: World;
    private readonly root: Entity;
    private readonly prefab: SceneDocument;
    private readonly tree: DocumentTree;
    private readonly indices: readonly number[];
    private readonly kept: ReadonlySet<string>;
    private readonly entityOf = new Map<number, Entity>();
    private readonly indexOf = new Map<Entity, number>();
    private readonly leftoverIdOf = new Map<Entity, number>();
    private readonly displaced = new Set<Entity>();
    private readonly dropped: DroppedPrefabEntity[] = [];
    private readonly movedBack: (string | undefined)[] = [];
    private readonly created: Entity[] = [];

    public constructor(private readonly tools: PrefabSyncTools, private readonly request: PrefabSyncRequest) {
        const {root, instance, prefab, keptOverrides} = request;
        this.world = tools.world;
        this.root = root;
        this.prefab = prefab;
        this.kept = keptOverrides;
        this.tree = documentTree(prefab);
        this.indices = indicesParentsFirst(this.tree);
        const match = matchPrefabEntities(prefab, instance.document, this.tree);
        for (const [prefabIndex, instanceIndex] of match.instanceIndexOf) this.hold(prefabIndex, instance.entities[instanceIndex]);
        for (const [instanceIndex, prefabId] of match.leftoverPrefabIdOf) this.leftoverIdOf.set(instance.entities[instanceIndex], prefabId);
    }

    public run(): PrefabSyncResult {
        const doomed = new Set([...this.leftoverIdOf.keys(), ...this.addedChildrenToDrop()]);
        this.createMissing();
        const orderedBefore = this.childrenByPrefabParent();
        this.placeUnderParents(doomed);
        const ownOrderLost = this.orderChildren(orderedBefore);
        this.destroy(doomed);
        for (const index of this.indices) {
            const entity = this.entityOf.get(index);
            if (entity !== undefined) this.syncEntity(index, entity);
        }
        this.listEntities();
        return {created: this.created, dropped: this.dropped, movedBack: this.movedBack, ownOrderLost};
    }

    private hold(prefabIndex: number, entity: Entity): void {
        this.entityOf.set(prefabIndex, entity);
        this.indexOf.set(entity, prefabIndex);
    }

    private pathOf(index: number): string {
        return prefabEntityPath(this.prefab, this.tree, index);
    }

    private prefabParentOf(index: number): number | undefined {
        const parentId = parentIdOf(this.prefab.entities[index]);
        return parentId === undefined ? undefined : this.tree.indexById.get(parentId);
    }

    private liveParentInPrefabOf(index: number): Entity | undefined {
        const parent = this.prefabParentOf(index);
        return parent === undefined ? undefined : this.entityOf.get(parent);
    }

    private isAdded(entity: Entity): boolean {
        return !this.indexOf.has(entity) && !this.leftoverIdOf.has(entity);
    }

    private addedChildrenToDrop(): Entity[] {
        return [...this.entityOf].flatMap(([index, entity]) => this.request.dropsChildrenAddedTo(this.pathOf(index)) ? liveChildrenInOrder(this.world, entity).filter(child => this.isAdded(child)) : []);
    }

    private createMissing(): void {
        const present = new Set<number>();
        const missing: number[] = [];
        for (const index of this.indices) {
            const parent = this.prefabParentOf(index);
            const isLive = this.entityOf.has(index);
            const isWanted = parent !== undefined && present.has(parent) && !this.kept.has(entityPropertyPath(this.pathOf(index), ENTITY_REMOVED_PROPERTY));
            if (!isLive && !isWanted) continue;
            present.add(index);
            if (!isLive) missing.push(index);
        }
        if (missing.length === 0) return;
        missing.sort((a, b) => a - b);
        const among = new Set(missing);
        const entities = missing.map(index => among.has(this.prefabParentOf(index)!) ? this.prefab.entities[index] : withoutParent(this.prefab.entities[index]));
        const instantiated = instantiateDocument(this.world, this.tools.registry, {format: this.prefab.format, version: this.prefab.version, entities}, {
            assets: this.tools.assets,
            parent: this.root,
            unknownComponentTypes: SKIPPED_UNKNOWN_TYPES,
        });
        missing.forEach((index, position) => this.hold(index, instantiated.entities[position]));
        this.created.push(...instantiated.entities);
    }

    private childrenByPrefabParent(): Map<number, Entity[]> {
        const created = new Set(this.created);
        const children = new Map<number, Entity[]>();
        for (const [index, entity] of this.entityOf) {
            children.set(index, liveChildrenInOrder(this.world, entity).filter(child => this.indexOf.has(child) && !created.has(child)));
        }
        return children;
    }

    private placeUnderParents(doomed: ReadonlySet<Entity>): void {
        for (const index of this.indices) {
            const entity = this.entityOf.get(index);
            if (entity === undefined || entity === this.root) continue;
            const isPlaced = parentOf(this.world, entity) === this.liveParentInPrefabOf(index) || this.staysElsewhere(entity);
            if (!isPlaced || this.isInside(entity, doomed)) this.moveToPrefabParent(entity);
        }
    }

    private moveToPrefabParent(entity: Entity): void {
        const parent = this.liveParentInPrefabOf(this.indexOf.get(entity)!) ?? this.root;
        if (this.keepsOwnParent(entity)) this.movedBack.push(this.world.entityManager.nameOf(entity));
        this.displaced.add(entity);
        for (let keeper = this.keeperBetween(parent, entity); keeper !== undefined; keeper = this.keeperBetween(parent, entity)) this.moveToPrefabParent(keeper);
        setParent(this.world.entityManager, entity, parent);
    }

    private keepsOwnParent(entity: Entity): boolean {
        const index = this.indexOf.get(entity);
        return index !== undefined && !this.displaced.has(entity) && this.kept.has(entityPropertyPath(this.pathOf(index), PARENT_OVERRIDE));
    }

    private staysElsewhere(entity: Entity): boolean {
        const index = this.indexOf.get(entity);
        if (index === undefined || this.displaced.has(entity)) return false;
        return this.keepsOwnParent(entity) || this.liveParentInPrefabOf(index) === undefined;
    }

    private isInside(entity: Entity, roots: ReadonlySet<Entity>): boolean {
        for (let current: Entity | undefined = entity; current !== undefined && current !== this.root; current = parentOf(this.world, current)) if (roots.has(current)) return true;
        return false;
    }

    private keeperBetween(descendant: Entity, ancestor: Entity): Entity | undefined {
        let keeper: Entity | undefined;
        for (let current: Entity | undefined = descendant; current !== undefined && current !== this.root; current = parentOf(this.world, current)) {
            if (current === ancestor) return keeper;
            if (keeper === undefined && this.staysElsewhere(current)) keeper = current;
        }
        return undefined;
    }

    private orderChildren(before: ReadonlyMap<number, readonly Entity[]>): boolean {
        let ownOrderLost = false;
        for (const [index, entity] of this.entityOf) {
            const current = liveChildrenInOrder(this.world, entity);
            const wanted = this.tree.childrenOf(index).map(child => this.entityOf.get(child)).filter((child): child is Entity => child !== undefined && parentOf(this.world, child) === entity);
            const fromPrefab = new Set(wanted);
            let next = 0;
            const ordered = current.map(child => fromPrefab.has(child) ? wanted[next++] : child);
            if (!sameOrder(current, ordered)) ordered.forEach((child, position) => setParent(this.world.entityManager, child, entity, position));
            const stayed = (before.get(index) ?? []).filter(child => fromPrefab.has(child));
            const stayedInOrder = wanted.filter(child => stayed.includes(child));
            if (!sameOrder(stayed, stayedInOrder) && this.isOwnOrder(stayed)) ownOrderLost = true;
        }
        return ownOrderLost;
    }

    private isOwnOrder(siblings: readonly Entity[]): boolean {
        const previous = this.request.previousPrefabOrNone;
        if (previous === undefined) return true;
        const tree = documentTree(previous);
        const rankById = new Map(indicesParentsFirst(tree).map((index, rank) => [previous.entities[index].id, rank]));
        const ranks = siblings.map(entity => rankById.get(this.prefab.entities[this.indexOf.get(entity)!].id)).filter(rank => rank !== undefined);
        return ranks.some((rank, position) => position > 0 && rank < ranks[position - 1]);
    }

    private destroy(doomed: ReadonlySet<Entity>): void {
        const nameOf = (entity: Entity) => this.world.entityManager.nameOf(entity);
        for (const [entity, prefabId] of this.leftoverIdOf) {
            const overrides = [...this.kept].filter(path => prefabIdInPath(path) === prefabId).map(propertyInPath).filter(property => property !== CHILDREN_ADDED_PROPERTY);
            const addedChildNames = liveChildrenInOrder(this.world, entity).filter(child => this.isAdded(child)).map(nameOf);
            if (overrides.length > 0 || addedChildNames.length > 0) this.dropped.push({entityName: nameOf(entity), overrides, addedChildNames});
        }
        for (const entity of doomed) if (this.world.entityManager.exists(entity)) destroyWithDescendants(this.world, entity);
    }

    private decodeContext(): FieldDecodeContext {
        return {
            entityOf: prefabId => {
                const index = this.tree.indexById.get(prefabId);
                return index === undefined ? undefined : this.entityOf.get(index);
            },
            reportDanglingEntity: ignore,
            assets: this.tools.assets,
            fieldTypes: this.tools.registry,
        };
    }

    private encodeContext(): FieldEncodeContext {
        return {
            sceneIdOf: entity => {
                const index = this.indexOf.get(entity);
                return index === undefined ? undefined : this.prefab.entities[index].id;
            },
            reportDanglingEntity: ignore,
            reportUnsavedAsset: ignore,
            fieldTypes: this.tools.registry,
        };
    }

    private syncEntity(prefabIndex: number, entity: Entity): void {
        const path = this.pathOf(prefabIndex);
        const isRoot = path === ROOT_ENTITY_PATH;
        const record = this.prefab.entities[prefabIndex];
        const {registry} = this.tools;
        const entityManager = this.world.entityManager;
        if (!isRoot && !this.kept.has(entityPropertyPath(path, ENTITY_NAME_PROPERTY)) && (entityManager.nameOf(entity) ?? null) !== record.name) {
            renameEntity(this.world, entity, record.name);
        }
        if (!this.kept.has(entityPropertyPath(path, ENTITY_ENABLED_PROPERTY)) && entityManager.isEnabled(entity) !== record.enabled) {
            setEntityEnabled(this.world, entity, record.enabled);
        }
        const isSynced = (typeName: string) => typeName !== PARENT_COMPONENT_NAME && isComparedComponent(typeName, isRoot) && !this.kept.has(componentOverridePath(path, typeName));
        for (const typeName of Object.keys(record.components)) {
            const schema = isSynced(typeName) ? registry.byName(typeName) : undefined;
            if (schema === undefined || schema.persistence === "implied") continue;
            this.syncComponent(entity, schema, record.components[typeName], path);
        }
        for (const type of getOwner(this.world, entity)!.componentTypes) {
            const schema = registry.byType(type);
            if (schema === undefined || schema.persistence === "implied" || record.components[schema.name] !== undefined) continue;
            if (isSynced(schema.name)) entityManager.removeComponent(entity, type);
        }
    }

    private syncComponent(entity: Entity, schema: ComponentSchema, values: SceneFieldValues, path: string): void {
        const decode = this.decodeContext(), encode = this.encodeContext();
        const entityManager = this.world.entityManager;
        const type = ComponentType.of(schema.ctor);
        const existing = entityManager.getComponent<Component>(entity, type);
        if (existing === undefined) {
            const component = schema.create();
            for (const field of schema.fields) {
                const json = authoredOrDefaultJson(field, values[field.key]);
                if (json !== undefined) assignFieldValue(component, field, decodeFieldValue(field, json, decode, fieldOverridePath(path, schema.name, field.key)));
            }
            const missesEntity = schema.fields.some(field => isEntityField(field) && !field.nullable && fieldsOf(component)[field.key] === NULL_ENTITY);
            if (!missesEntity) entityManager.addComponent(entity, component);
            return;
        }
        for (const field of schema.fields) {
            const json = authoredOrDefaultJson(field, values[field.key]);
            const fieldPath = fieldOverridePath(path, schema.name, field.key);
            if (json === undefined || this.kept.has(fieldPath)) continue;
            const current = fieldsOf(existing)[field.key];
            let equal: boolean;
            try {
                equal = sceneJsonEquals(encodeFieldValue(field, current, encode, fieldPath), json);
            } catch {
                equal = false;
            }
            if (!equal) assignFieldValue(existing, field, decodeFieldValue(field, json, decode, fieldPath));
        }
    }

    private listEntities(): void {
        this.list(this.root, this.prefab.entities.map((record, index) => new PrefabInstanceEntity(this.entityOf.get(index) ?? NULL_ENTITY, record.id)));
        for (const [index, entity] of this.entityOf) {
            const nested = entity === this.root ? undefined : this.world.entityManager.getComponent<PrefabInstance>(entity, PrefabInstance);
            if (nested !== undefined) this.list(entity, this.nestedEntries(index, nested));
        }
    }

    private nestedEntries(index: number, nested: PrefabInstance): PrefabInstanceEntity[] {
        const byId = new Map(nested.entities.map(entry => [entry.id, entry]));
        for (const {entityIdOrNull, prefabId} of listedEntitiesOf(this.prefab.entities[index])) {
            const listedIndex = entityIdOrNull === null ? undefined : this.tree.indexById.get(entityIdOrNull);
            const entity = listedIndex === undefined ? undefined : this.entityOf.get(listedIndex);
            if (entity !== undefined || !byId.has(prefabId)) byId.set(prefabId, new PrefabInstanceEntity(entity ?? NULL_ENTITY, prefabId));
        }
        return [...byId.values()];
    }

    private list(entity: Entity, entries: PrefabInstanceEntity[]): void {
        const instance = this.world.entityManager.getComponent<PrefabInstance>(entity, PrefabInstance)!;
        const listed = instance.entities;
        const unchanged = listed.length === entries.length && entries.every((entry, index) => entry.entity === listed[index].entity && entry.id === listed[index].id);
        if (!unchanged) instance.entities = entries;
    }
}
