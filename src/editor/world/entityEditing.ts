import type {Component, ComponentCtor, Entity, World} from "../../engine/core";
import {NULL_ENTITY} from "../../engine/core/entity";
import {ComponentType} from "../../engine/core/componentType";
import type {AnyCT} from "../../engine/util/tokenUtils";
import {destroyWithDescendants as destroyEngineSubtree} from "../../engine/translation/hierarchy";
import {Parent, ParentTransform} from "../../engine/translation/parent";
import {LocalPosition} from "../../engine/translation/localPosition";
import {LocalToWorld} from "../../engine/translation/localToWorld";
import {assignFieldValue, decodeFieldValue, defaultAssetFields, inferComponentSchema, isEntityField} from "../../engine/scene";
import type {ComponentSchema, ComponentSchemaRegistry, SceneAssetLoader, SceneJsonObject} from "../../engine/scene";
import type {EditorComponentValues} from "../editorProtocol";
import {encodeFullFieldValue, requireSceneEntity} from "./entityInspection";
import {requireNoCycle, subtreeOf} from "./hierarchyEditing";
import {editableComponentOf, editorDecodeContext, fieldsOf, requireFieldsSchema, unregisteredTypeNamed} from "./fieldEditing";

const NO_INITIAL_COMPONENTS: EditorComponentValues = {};
const NO_VALUES: SceneJsonObject = {};

interface NewComponent {
    readonly schema: ComponentSchema;
    readonly component: Component;
}

function quotedKeys(keys: readonly string[]): string {
    return keys.map(key => JSON.stringify(key)).join(", ");
}

function missingRequiredEntities(schema: ComponentSchema, component: Component): string[] {
    const values = fieldsOf(component);
    return schema.fields.filter(field => isEntityField(field) && !field.nullable && values[field.key] === NULL_ENTITY).map(field => field.key);
}

function decodeValuesOnto(
    world: World,
    registry: ComponentSchemaRegistry,
    assets: SceneAssetLoader,
    schema: ComponentSchema,
    component: Component,
    values: SceneJsonObject,
    typeName: string,
): void {
    const unknownKeys = Object.keys(values).filter(key => !schema.fields.some(field => field.key === key));
    if (unknownKeys.length > 0) throw new Error(`${typeName} has no field${unknownKeys.length === 1 ? "" : "s"} ${quotedKeys(unknownKeys)}`);
    const context = editorDecodeContext(world, registry, assets);
    const authored = {...defaultAssetFields(schema.fields), ...values};
    for (const field of schema.fields) {
        const json = authored[field.key];
        if (json === undefined) continue;
        const value = decodeFieldValue(field, json, context, `${typeName}.${field.key}`);
        assignFieldValue(component, field, value);
    }
}

function createInferred(type: AnyCT, typeName: string): Component {
    try {
        return new (type.ctor as ComponentCtor<Component>)();
    } catch (error) {
        throw new Error(`${typeName} could not be created without constructor arguments: ${error instanceof Error ? error.message : String(error)}`);
    }
}

function unregisteredType(world: World, registry: ComponentSchemaRegistry, typeName: string): AnyCT {
    const type = unregisteredTypeNamed(world, registry, typeName);
    if (type === undefined) throw new Error(`No component type named "${typeName}" is registered`);
    return type;
}

function newComponent(world: World, registry: ComponentSchemaRegistry, assets: SceneAssetLoader, typeName: string, values: SceneJsonObject): NewComponent {
    const registered = registry.byName(typeName) === undefined ? undefined : requireFieldsSchema(registry, typeName);
    const component = registered === undefined ? createInferred(unregisteredType(world, registry, typeName), typeName) : registered.create();
    const schema = registered ?? inferComponentSchema(component);
    decodeValuesOnto(world, registry, assets, schema, component, values, typeName);
    return {schema, component};
}

function completeNewComponent(world: World, registry: ComponentSchemaRegistry, assets: SceneAssetLoader, typeName: string, values: SceneJsonObject): Component {
    const {schema, component} = newComponent(world, registry, assets, typeName, values);
    const missing = missingRequiredEntities(schema, component);
    if (missing.length > 0) throw new Error(`${typeName} needs ${quotedKeys(missing)} set to an entity in its values`);
    return component;
}

export function defaultComponentFields(world: World, registry: ComponentSchemaRegistry, assets: SceneAssetLoader, typeName: string): SceneJsonObject {
    const {schema, component} = newComponent(world, registry, assets, typeName, NO_VALUES), values = fieldsOf(component);
    return Object.fromEntries(schema.fields.map(field => [field.key, encodeFullFieldValue(world, registry, field, values[field.key], `${typeName}.${field.key}`)]));
}

export function addComponentTo(
    world: World,
    registry: ComponentSchemaRegistry,
    assets: SceneAssetLoader,
    entity: Entity,
    typeName: string,
    values: SceneJsonObject,
): void {
    requireSceneEntity(world, entity);
    const entityManager = world.entityManager;
    const type = registry.byName(typeName) === undefined ? unregisteredType(world, registry, typeName) : ComponentType.of(requireFieldsSchema(registry, typeName).ctor);
    if (entityManager.hasComponent(entity, type)) throw new Error(`Entity ${entity} already has ${typeName}`);
    const component = completeNewComponent(world, registry, assets, typeName, values);
    if (component instanceof Parent) requireNoCycle(world, entity, component.entity);
    entityManager.addComponent(entity, component);
}

export function removeComponentFrom(world: World, registry: ComponentSchemaRegistry, entity: Entity, typeName: string): void {
    requireSceneEntity(world, entity);
    const target = editableComponentOf(world, registry, entity, typeName);
    const entityManager = world.entityManager;
    if (target.schema.ctor === Parent) entityManager.removeComponent(entity, ParentTransform);
    entityManager.removeComponent(entity, target.type);
}

export function renameEntity(world: World, entity: Entity, name: string | null): void {
    requireSceneEntity(world, entity);
    world.entityManager.setName(entity, name ?? undefined);
}

function initialComponent(world: World, registry: ComponentSchemaRegistry, assets: SceneAssetLoader, typeName: string, values: SceneJsonObject): Component {
    const schema = requireFieldsSchema(registry, typeName);
    if (schema.ctor === Parent) throw new Error("A new entity takes its parent from parent, not from a Parent component");
    return completeNewComponent(world, registry, assets, typeName, values);
}

export function createEditorEntity(
    world: World,
    registry: ComponentSchemaRegistry,
    assets: SceneAssetLoader,
    name: string | undefined,
    parent: Entity | undefined,
    initial: EditorComponentValues = NO_INITIAL_COMPONENTS,
): Entity {
    if (parent !== undefined) requireSceneEntity(world, parent);
    const requested = Object.entries(initial).map(([typeName, values]) => initialComponent(world, registry, assets, typeName, values));
    const requestedTypes = new Set(requested.map(component => component.constructor));
    const defaults = [new LocalPosition(), new LocalToWorld()].filter(component => !requestedTypes.has(component.constructor));
    const components: Component[] = [...defaults, ...requested];
    if (parent !== undefined) components.push(new Parent(parent));
    return world.entityManager.createEntity(name, components);
}

export function destroyWithDescendants(world: World, root: Entity): Entity[] {
    requireSceneEntity(world, root);
    const doomed = subtreeOf(world, root);
    destroyEngineSubtree(world, world.entityManager, root);
    return doomed;
}

export function setEntityEnabled(world: World, entity: Entity, enabled: boolean): void {
    requireSceneEntity(world, entity);
    world.entityManager.setEnabledState(entity, enabled);
}

export function destroyAllEntities(world: World, entities: readonly Entity[]): void {
    const entityManager = world.entityManager;
    for (const entity of entities) if (entityManager.exists(entity)) entityManager.destroyEntity(entity);
}
