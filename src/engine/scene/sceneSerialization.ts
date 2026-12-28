import type {Entity, World} from "../core";
import {ComponentType} from "../core/componentType";
import type {AnyCT} from "../util/tokenUtils";
import {Parent} from "../translation/parent";
import type {SpriteImage} from "../rendering/2d/spriteImage";
import type {ComponentSchema} from "./fieldSchema";
import type {ComponentSchemaRegistry} from "./componentSchemaRegistry";
import type {FieldEncodeContext} from "./fieldValueCodec";
import {NotSaved} from "./notSaved";
import {encodeSavedFields} from "./savedFields";
import {FIRST_SCENE_ENTITY_ID, SCENE_DOCUMENT_FORMAT, SCENE_DOCUMENT_VERSION} from "./sceneDocument";
import type {SceneDocument, SceneEntityRecord, SceneFieldValues} from "./sceneDocument";
import {componentPath, PARENT_COMPONENT_NAME, PARENT_ENTITY_KEY, resourcePath} from "./sceneDocumentPaths";
import {isSceneEntity, sceneRowsInCreationOrder} from "./sceneEntityRows";
import type {EntityRow} from "./sceneEntityRows";
import {childEntitiesOf, parentEntityOf, siblingOrderOf} from "./sceneHierarchy";
import {SkippedTypeCounter} from "./sceneReports";
import type {SceneSaveReport} from "./sceneReports";

export interface SceneSnapshot {
    readonly document: SceneDocument;
    readonly entities: readonly Entity[];
}

export interface SerializedScene extends SceneSnapshot {
    readonly report: SceneSaveReport;
}

export interface SceneSaveOptions {
    readonly recordIdsOf?: (entitiesInDocumentOrder: readonly Entity[]) => readonly number[];
}

const POSITIONAL_RECORD_IDS: SceneSaveOptions = {};

interface SerializedRows {
    readonly records: SceneEntityRecord[];
    readonly entities: Entity[];
    readonly sceneIdByEntity: ReadonlyMap<Entity, number>;
    readonly context: FieldEncodeContext;
    readonly skipped: SkippedTypeCounter;
    readonly danglingEntityRefs: string[];
    readonly unsavedAssets: string[];
}

function savesHierarchy(registry: ComponentSchemaRegistry): boolean {
    const schema = registry.byType(ComponentType.of(Parent));
    return schema !== undefined && schema.persistence === "fields";
}

function sameOrder(a: readonly Entity[], b: readonly Entity[]): boolean {
    return a.length === b.length && a.every((entity, index) => entity === b[index]);
}

function siblingIndicesToSave(world: World, registry: ComponentSchemaRegistry, entities: readonly Entity[], explicitRootOrder?: readonly Entity[]): Map<Entity, number> {
    const saved = new Map<Entity, number>();
    if (!savesHierarchy(registry)) return saved;
    const order = siblingOrderOf(world, entities, explicitRootOrder);
    const documentIndex = new Map<Entity, number>();
    entities.forEach((entity, index) => documentIndex.set(entity, index));
    const byDocumentOrder = (group: readonly Entity[]) => [...group].sort((a, b) => documentIndex.get(a)! - documentIndex.get(b)!);
    const recordGroup = (group: readonly Entity[]) => {
        if (sameOrder(group, byDocumentOrder(group))) return;
        group.forEach((entity, index) => saved.set(entity, index));
    };
    recordGroup(order.roots);
    for (const children of order.childrenOf.values()) recordGroup(children);
    return saved;
}

function chosenRecordIds(entities: readonly Entity[], ids: readonly number[]): Map<Entity, number> {
    if (ids.length !== entities.length) throw new Error(`Scene save: ${ids.length} record ids were chosen for ${entities.length} entities`);
    const idByEntity = new Map<Entity, number>();
    const entityById = new Map<number, Entity>();
    entities.forEach((entity, index) => {
        const id = ids[index];
        if (!Number.isSafeInteger(id) || id < FIRST_SCENE_ENTITY_ID) {
            throw new Error(`Scene save: entity ${entity} was given the record id ${id}, which is not a whole number >= ${FIRST_SCENE_ENTITY_ID}`);
        }
        const holder = entityById.get(id);
        if (holder !== undefined) throw new Error(`Scene save: entities ${holder} and ${entity} were both given the record id ${id}`);
        entityById.set(id, entity);
        idByEntity.set(entity, id);
    });
    return idByEntity;
}

function recordIdsOf(entities: readonly Entity[], options: SceneSaveOptions): Map<Entity, number> {
    if (options.recordIdsOf !== undefined) return chosenRecordIds(entities, options.recordIdsOf(entities));
    const idByEntity = new Map<Entity, number>();
    entities.forEach((entity, index) => idByEntity.set(entity, index + FIRST_SCENE_ENTITY_ID));
    return idByEntity;
}

function serializeRows(world: World, registry: ComponentSchemaRegistry, rows: readonly EntityRow[], options: SceneSaveOptions, explicitRootOrder?: readonly Entity[]): SerializedRows {
    const entities = rows.map(row => row.entity);
    const sceneIdByEntity = recordIdsOf(entities, options);
    const siblingIndices = siblingIndicesToSave(world, registry, entities, explicitRootOrder);

    const skipped = new SkippedTypeCounter();
    const danglingEntityRefs: string[] = [];
    const unsavedAssets: string[] = [];
    const context: FieldEncodeContext = {
        sceneIdOf: entity => sceneIdByEntity.get(entity),
        reportDanglingEntity: path => danglingEntityRefs.push(path),
        reportUnsavedAsset: path => unsavedAssets.push(path),
        inlineSpriteImageEncodings: new Map<SpriteImage, string>(),
        fieldTypes: registry,
    };

    const records = rows.map((row, index): SceneEntityRecord => {
        const saved: {schema: ComponentSchema, type: AnyCT}[] = [];
        for (const type of row.archetype.componentTypes) {
            const schema = registry.byType(type);
            if (schema === undefined) skipped.add(type.ctor.name);
            else if (schema.persistence !== "implied") saved.push({schema, type});
        }
        saved.sort((a, b) => registry.indexOf(a.schema) - registry.indexOf(b.schema));

        const components: {[componentName: string]: SceneFieldValues} = {};
        for (const {schema, type} of saved) {
            components[schema.name] = schema.persistence === "fields"
                ? encodeSavedFields(schema.fields, row.archetype.getColumn(type)!.get(row.row), context, componentPath(index, schema.name))
                : {};
        }
        const id = sceneIdByEntity.get(row.entity)!;
        const name = world.entityManager.nameOf(row.entity) ?? null;
        const siblingIndex = siblingIndices.get(row.entity);
        return siblingIndex === undefined
            ? {id, name, enabled: row.enabled, components}
            : {id, name, enabled: row.enabled, siblingIndex, components};
    });
    return {records, entities, sceneIdByEntity, context, skipped, danglingEntityRefs, unsavedAssets};
}

function serializeResources(world: World, registry: ComponentSchemaRegistry, context: FieldEncodeContext): {[resourceName: string]: SceneFieldValues} | undefined {
    let resources: {[resourceName: string]: SceneFieldValues} | undefined;
    for (const schema of registry.resourceSchemas) {
        const resource = world.resources.tryGet(schema.ctor);
        if (resource === undefined) continue;
        (resources ??= {})[schema.name] = encodeSavedFields(schema.fields, resource, context, resourcePath(schema.name));
    }
    return resources;
}

function isLeftOut(world: World, entity: Entity): boolean {
    return world.entityManager.hasComponent(entity, NotSaved);
}

function isWithinLeftOut(world: World, entity: Entity): boolean {
    for (let current: Entity | undefined = entity; current !== undefined; current = parentEntityOf(world, current)) {
        if (isLeftOut(world, current)) return true;
    }
    return false;
}

export function serializeWorld(world: World, registry: ComponentSchemaRegistry, options: SceneSaveOptions = POSITIONAL_RECORD_IDS): SerializedScene {
    const serialized = serializeRows(world, registry, sceneRowsInCreationOrder(world).filter(row => !isWithinLeftOut(world, row.entity)), options);
    const document: SceneDocument = {format: SCENE_DOCUMENT_FORMAT, version: SCENE_DOCUMENT_VERSION, entities: serialized.records};
    const resources = serializeResources(world, registry, serialized.context);
    if (resources !== undefined) document.resources = resources;
    return {
        document,
        entities: serialized.entities,
        report: {skippedComponentTypes: serialized.skipped.list(), danglingEntityRefs: serialized.danglingEntityRefs, unsavedAssets: serialized.unsavedAssets},
    };
}

function linkedChildrenByParent(world: World, rows: readonly EntityRow[]): Map<Entity, Entity[]> {
    const parentType = ComponentType.of(Parent);
    const byParent = new Map<Entity, Entity[]>();
    for (const row of rows) {
        const link = row.archetype.getColumn(parentType)?.get(row.row) as Parent | undefined;
        if (link === undefined || link.entity === row.entity) continue;
        let children = byParent.get(link.entity);
        if (children === undefined) byParent.set(link.entity, children = []);
        children.push(row.entity);
    }
    for (const row of rows) {
        for (const child of childEntitiesOf(world, row.entity)) {
            let children = byParent.get(row.entity);
            if (children === undefined) byParent.set(row.entity, children = []);
            if (!children.includes(child)) children.push(child);
        }
    }
    return byParent;
}

function withLinkedDescendants(roots: readonly Entity[], linkedChildren: ReadonlyMap<Entity, readonly Entity[]>, isSaved: (entity: Entity) => boolean): Set<Entity> {
    const included = new Set(roots);
    for (const entity of included) {
        for (const child of linkedChildren.get(entity) ?? []) if (isSaved(child)) included.add(child);
    }
    return included;
}

function serializeIncluded(world: World, registry: ComponentSchemaRegistry, roots: readonly Entity[], included: ReadonlySet<Entity>, rows: readonly EntityRow[], options: SceneSaveOptions): SerializedScene {
    const documentRoots = roots.filter(root => {
        const parent = parentEntityOf(world, root);
        return parent === undefined || !included.has(parent);
    });
    const serialized = serializeRows(world, registry, rows, options, documentRoots);
    const rootParentPaths = new Set(documentRoots.map(root => {
        const index = serialized.entities.indexOf(root);
        return `${componentPath(index, registry.byType(ComponentType.of(Parent))?.name ?? PARENT_COMPONENT_NAME)}.${PARENT_ENTITY_KEY}`;
    }));
    return {
        document: {format: SCENE_DOCUMENT_FORMAT, version: SCENE_DOCUMENT_VERSION, entities: serialized.records},
        entities: serialized.entities,
        report: {
            skippedComponentTypes: serialized.skipped.list(),
            danglingEntityRefs: serialized.danglingEntityRefs.filter(path => !rootParentPaths.has(path)),
            unsavedAssets: serialized.unsavedAssets,
        },
    };
}

export function serializeEntityGroups(world: World, registry: ComponentSchemaRegistry, groups: readonly (readonly Entity[])[], options: SceneSaveOptions = POSITIONAL_RECORD_IDS): SerializedScene[] {
    for (const root of groups.flat()) {
        if (!isSceneEntity(world, root)) throw new Error(`serializeEntities: entity ${root} is not a scene entity of this world`);
    }
    const allRows = sceneRowsInCreationOrder(world);
    const rowIndexOf = new Map<Entity, number>();
    allRows.forEach((row, index) => rowIndexOf.set(row.entity, index));
    const linkedChildren = linkedChildrenByParent(world, allRows);
    return groups.map(roots => {
        const included = withLinkedDescendants(roots, linkedChildren, entity => rowIndexOf.has(entity) && !isLeftOut(world, entity));
        const rowIndices = [...included].map(entity => rowIndexOf.get(entity)!).sort((a, b) => a - b);
        return serializeIncluded(world, registry, roots, included, rowIndices.map(index => allRows[index]), options);
    });
}

export function serializeEntities(world: World, registry: ComponentSchemaRegistry, roots: readonly Entity[], options: SceneSaveOptions = POSITIONAL_RECORD_IDS): SerializedScene {
    return serializeEntityGroups(world, registry, [roots], options)[0];
}
