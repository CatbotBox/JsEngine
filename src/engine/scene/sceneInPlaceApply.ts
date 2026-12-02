import type {Component, Entity, World} from "../core";
import {ComponentType} from "../core/componentType";
import {getOwner} from "../core/ownership";
import type {AnyCT} from "../util/tokenUtils";
import {Children} from "../translation/children";
import {Parent, ParentTransform} from "../translation/parent";
import type {SpriteImage} from "../rendering/2d/spriteImage";
import type {FieldSchema} from "./fieldSchema";
import type {ComponentSchemaRegistry} from "./componentSchemaRegistry";
import {assignFieldValue} from "./fieldAssignment";
import type {FieldDecodeContext, FieldEncodeContext} from "./fieldValueCodec";
import {isEditorOnlyArchetype} from "./sceneEntityRows";
import {setSceneRootOrder} from "./sceneHierarchy";
import {loadedHierarchy, orderChildren} from "./sceneLoadHierarchy";
import {
    assignResourceFields,
    decodeEntityFields,
    decodeValueFields,
    encodesTo,
    fieldsOf,
    ignore,
    instantiate,
    instantiateReferring,
    missesRequiredEntity,
    planComponents,
    planResources,
    prepare,
    prepareResource,
    referenceContext,
    valueDecodeContext,
} from "./sceneLoadPlan";
import type {PlannedComponent, PreparedComponent, SceneLoadOptions, SceneLoadResult} from "./sceneLoadPlan";
import {LoadReportBuilder} from "./sceneReports";
import type {SceneSnapshot} from "./sceneSerialization";

interface FieldChange {
    readonly type: AnyCT;
    readonly field: FieldSchema;
    readonly value: unknown;
}

interface InPlaceChanges {
    readonly removals: AnyCT[];
    readonly additions: PreparedComponent[];
    readonly fieldChanges: FieldChange[];
    readonly referringComponents: PreparedComponent[];
}

function impliedByRemovedParent(world: World, entity: Entity, removals: readonly AnyCT[]): AnyCT[] {
    const parentTypeId = ComponentType.of(Parent).id;
    if (!removals.some(type => type.id === parentTypeId)) return [];
    return world.entityManager.hasComponent(entity, ParentTransform) ? [ComponentType.of(ParentTransform)] : [];
}

function planInPlaceChanges(
    world: World,
    registry: ComponentSchemaRegistry,
    entity: Entity | undefined,
    planned: readonly PlannedComponent[],
    valueContext: FieldDecodeContext,
    comparisonContext: FieldEncodeContext,
): InPlaceChanges {
    const changes: InPlaceChanges = {removals: [], additions: [], fieldChanges: [], referringComponents: []};
    const plannedTypeIds = new Set(planned.map(component => component.type.id));
    if (entity !== undefined) {
        for (const type of getOwner(world, entity)!.componentTypes) {
            const schema = registry.byType(type);
            if (schema !== undefined && schema.persistence !== "implied" && !plannedTypeIds.has(type.id)) changes.removals.push(type);
        }
        changes.removals.push(...impliedByRemovedParent(world, entity, changes.removals));
    }
    for (const component of planned) {
        const current = entity === undefined ? undefined : world.entityManager.getComponent<Component>(entity, component.type);
        if (current === undefined) {
            const prepared = prepare(component, valueContext);
            if (component.refersToEntities) changes.referringComponents.push(prepared);
            else changes.additions.push(prepared);
            continue;
        }
        const currentFields = fieldsOf(current);
        const changed = component.valueFields.filter(field =>
            !encodesTo(field.field, currentFields[field.field.key], field.json, comparisonContext, field.path));
        for (const {field, value} of decodeValueFields(changed, valueContext)) changes.fieldChanges.push({type: component.type, field, value});
        if (component.refersToEntities) changes.referringComponents.push({planned: component, values: []});
    }
    return changes;
}

function sceneEntitiesNotIn(world: World, kept: ReadonlySet<Entity>): Entity[] {
    const extra: Entity[] = [];
    for (const archetype of world.archetypes.values()) {
        if (isEditorOnlyArchetype(archetype)) continue;
        const count = archetype.entityCountIncludingDisabled;
        for (let row = 0; row < count; row++) {
            const entity = archetype.getEntityAtIndex(row);
            if (!kept.has(entity)) extra.push(entity);
        }
    }
    return extra;
}

function applyReferringComponent(world: World, entity: Entity, prepared: PreparedComponent, context: FieldDecodeContext, report: LoadReportBuilder): Component | undefined {
    const entityManager = world.entityManager;
    const existing = entityManager.getComponent<Component>(entity, prepared.planned.type);
    if (existing === undefined) return instantiateReferring(prepared, context, report);
    const fields = fieldsOf(existing);
    for (const {field, value} of decodeEntityFields(prepared.planned.entityFields, context)) {
        if (fields[field.key] !== value) fields[field.key] = value;
    }
    if (missesRequiredEntity(prepared.planned.schema, existing)) {
        entityManager.removeComponent(entity, prepared.planned.type);
        report.droppedComponents.push(prepared.planned.path);
    }
    return undefined;
}

// A Children entry whose child is gone or now has another Parent would make HierarchySyncSystem re-parent that child back.
function pruneStaleChildren(world: World): void {
    const entityManager = world.entityManager;
    const childrenType = ComponentType.of(Children);
    const parentType = ComponentType.of(Parent);
    for (const archetype of world.archetypes.values()) {
        const column = archetype.getColumn(childrenType);
        if (column === undefined) continue;
        const count = archetype.entityCountIncludingDisabled;
        for (let row = 0; row < count; row++) {
            const parent = archetype.getEntityAtIndex(row);
            const stale = (column.get(row) as Children).children.filter(child =>
                !entityManager.exists(child) || entityManager.getComponent<Parent>(child, parentType)?.entity !== parent);
            if (stale.length === 0) continue;
            const tracked = entityManager.getComponent<Children>(parent, childrenType)!;
            for (const child of stale) tracked.removeChildKeepingOrder(child);
        }
    }
}

export function applySceneInPlace(world: World, registry: ComponentSchemaRegistry, snapshot: SceneSnapshot, options: SceneLoadOptions = {}): SceneLoadResult {
    const {document} = snapshot;
    if (snapshot.entities.length !== document.entities.length) {
        throw new Error(`applySceneInPlace: the snapshot lists ${snapshot.entities.length} entities for ${document.entities.length} document entities`);
    }
    const entityManager = world.entityManager;
    const liveEntities = snapshot.entities.map(entity => entityManager.exists(entity) ? entity : undefined);
    const live = liveEntities.filter((entity): entity is Entity => entity !== undefined);
    if (new Set(live).size !== live.length) throw new Error("applySceneInPlace: the snapshot lists an entity twice");
    const report = new LoadReportBuilder();
    const valueContext = valueDecodeContext(registry, options, report);
    const comparisonContext: FieldEncodeContext = {
        sceneIdOf: () => undefined,
        reportDanglingEntity: ignore,
        reportUnsavedAsset: ignore,
        inlineSpriteImageEncodings: new Map<SpriteImage, string>(),
        fieldTypes: registry,
    };
    const planned = planComponents(registry, document, options, report);
    const preparedResources = planResources(registry, document, options, report).map(resource => prepareResource(resource, valueContext));
    const changes = planned.map((components, index) =>
        planInPlaceChanges(world, registry, liveEntities[index], components, valueContext, comparisonContext));

    const kept = new Set<Entity>(live);
    for (const extra of sceneEntitiesNotIn(world, kept)) entityManager.destroyEntity(extra);

    const entities = document.entities.map((record, index) => {
        const existing = liveEntities[index];
        const entityChanges = changes[index];
        if (existing === undefined) return entityManager.createEntity(record.name ?? undefined, entityChanges.additions.map(instantiate));
        for (const type of entityChanges.removals) entityManager.removeComponent(existing, type);
        if (entityChanges.additions.length > 0) entityManager.addComponents(existing, entityChanges.additions.map(instantiate));
        for (const change of entityChanges.fieldChanges) assignFieldValue(entityManager.getComponent<Component>(existing, change.type)!, change.field, change.value);
        return existing;
    });

    const references = referenceContext(document, entities, report, valueContext);
    changes.forEach((entityChanges, index) => {
        const added: Component[] = [];
        for (const prepared of entityChanges.referringComponents) {
            const instance = applyReferringComponent(world, entities[index], prepared, references, report);
            if (instance !== undefined) added.push(instance);
        }
        if (added.length > 0) entityManager.addComponents(entities[index], added);
    });

    document.entities.forEach((record, index) => {
        if (entityManager.isEnabled(entities[index]) !== record.enabled) entityManager.setEnabledState(entities[index], record.enabled);
        if ((entityManager.nameOf(entities[index]) ?? null) !== record.name) entityManager.setName(entities[index], record.name ?? undefined);
    });
    pruneStaleChildren(world);
    const hierarchy = loadedHierarchy(world, document, entities);
    orderChildren(world, hierarchy, entities);
    setSceneRootOrder(world, hierarchy.rootIndices.map(index => entities[index]));
    for (const resource of preparedResources) assignResourceFields(world, resource, references, comparisonContext);
    return {entities, report: report.build()};
}
