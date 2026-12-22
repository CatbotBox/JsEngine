import type {Component, Entity, World} from "../core";
import {ComponentType} from "../core/componentType";
import {Parent} from "../translation/parent";
import type {ComponentSchemaRegistry} from "./componentSchemaRegistry";
import {isSceneJsonObject} from "./sceneDocument";
import type {SceneDocument} from "./sceneDocument";
import {PARENT_COMPONENT_NAME, PARENT_ENTITY_KEY} from "./sceneDocumentPaths";
import {childrenComponentOf, loadedHierarchy, orderChildren, placeRoots, rootsHaveSiblingIndex} from "./sceneLoadHierarchy";
import type {DocumentHierarchy} from "./sceneLoadHierarchy";
import {
    assignResourceFields,
    instantiate,
    instantiateReferring,
    planComponents,
    planResources,
    prepare,
    prepareResource,
    referenceContext,
    valueDecodeContext,
} from "./sceneLoadPlan";
import type {PlannedComponent, SceneLoadOptions, SceneLoadResult} from "./sceneLoadPlan";
import {LoadReportBuilder} from "./sceneReports";

export interface InstantiateOptions extends SceneLoadOptions {
    readonly parent?: Entity | null;
    readonly siblingIndex?: number;
}

export interface InstantiatedDocument extends SceneLoadResult {
    readonly roots: readonly Entity[];
}

const DISABLED = false;

interface CreatedDocumentEntities {
    readonly entities: Entity[];
    readonly hierarchy: DocumentHierarchy;
}

function createDocumentEntities(
    world: World,
    registry: ComponentSchemaRegistry,
    document: SceneDocument,
    planned: readonly PlannedComponent[][],
    options: SceneLoadOptions,
    report: LoadReportBuilder,
): CreatedDocumentEntities {
    const entityManager = world.entityManager;
    const valueContext = valueDecodeContext(registry, options, report);
    const prepared = planned.map(components => components.map(component => prepare(component, valueContext)));

    const entities = document.entities.map((record, index) => entityManager.createEntity(
        record.name ?? undefined,
        prepared[index].filter(component => !component.planned.refersToEntities).map(instantiate),
    ));

    // Second pass: entity-referencing components (Parent.addCompanions adds Children to its target) need every entity to exist.
    const references = referenceContext(document, entities, report, valueContext);
    prepared.forEach((components, index) => {
        const referring: Component[] = [];
        for (const component of components) {
            if (!component.planned.refersToEntities) continue;
            const instance = instantiateReferring(component, references, report);
            if (instance !== undefined) referring.push(instance);
        }
        if (referring.length > 0) entityManager.addComponents(entities[index], referring);
    });

    const hierarchy = loadedHierarchy(world, document, entities);
    orderChildren(world, hierarchy, entities);
    document.entities.forEach((record, index) => {
        if (!record.enabled) entityManager.setEnabledState(entities[index], DISABLED);
    });
    return {entities, hierarchy};
}

export function deserializeInto(world: World, registry: ComponentSchemaRegistry, document: SceneDocument, options: SceneLoadOptions = {}): SceneLoadResult {
    const report = new LoadReportBuilder();
    const planned = planComponents(registry, document, options, report);
    const resourceContext = valueDecodeContext(registry, options, report);
    const preparedResources = planResources(registry, document, options, report).map(resource => prepareResource(resource, resourceContext));
    const created = createDocumentEntities(world, registry, document, planned, options, report);
    const rootEntities = created.hierarchy.rootIndices.map(index => created.entities[index]);
    if (rootsHaveSiblingIndex(document, created.hierarchy.rootIndices)) placeRoots(world, rootEntities, undefined);
    const references = referenceContext(document, created.entities, report, resourceContext);
    for (const resource of preparedResources) assignResourceFields(world, resource, references, undefined);
    return {entities: created.entities, report: report.build()};
}

export function withoutDetachedParents(registry: ComponentSchemaRegistry, document: SceneDocument): SceneDocument {
    const parentName = registry.byType(ComponentType.of(Parent))?.name ?? PARENT_COMPONENT_NAME;
    const ids = new Set(document.entities.map(record => record.id));
    const entities = document.entities.map(record => {
        const link = record.components[parentName];
        if (link === undefined) return record;
        const target = isSceneJsonObject(link) ? link[PARENT_ENTITY_KEY] : undefined;
        if (typeof target === "number" && ids.has(target)) return record;
        const components = {...record.components};
        delete components[parentName];
        return {...record, components};
    });
    return {...document, entities};
}

export function instantiateDocument(world: World, registry: ComponentSchemaRegistry, document: SceneDocument, options: InstantiateOptions = {}): InstantiatedDocument {
    const parent = options.parent ?? undefined;
    if (parent !== undefined && !world.entityManager.exists(parent)) throw new Error(`instantiateDocument: the parent entity ${parent} does not exist`);
    const placed = withoutDetachedParents(registry, document);
    const report = new LoadReportBuilder();
    const planned = planComponents(registry, placed, options, report);
    const created = createDocumentEntities(world, registry, placed, planned, options, report);
    const roots = created.hierarchy.rootIndices.map(index => created.entities[index]);
    if (parent !== undefined) {
        const entityManager = world.entityManager;
        roots.forEach((root, offset) => {
            entityManager.addComponent(root, new Parent(parent));
            const children = childrenComponentOf(world, parent);
            const index = options.siblingIndex === undefined ? children.children.length : options.siblingIndex + offset;
            children.insertChild(root, index);
        });
    } else if (options.siblingIndex !== undefined || rootsHaveSiblingIndex(placed, created.hierarchy.rootIndices)) {
        placeRoots(world, roots, options.siblingIndex);
    }
    return {entities: created.entities, roots, report: report.build()};
}
