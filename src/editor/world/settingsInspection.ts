import type {Resource, World} from "../../engine/core";
import {NULL_ENTITY} from "../../engine/core/entity";
import {
    assetReferencesOfEditedFields,
    assetReferencesOfFields,
    dataAssetPathOf,
    assignFieldValue,
    decodeFieldValue,
    defaultAssetFields,
    encodeDataAssetFields,
    isEntityField,
    withDefaultAssets,
} from "../../engine/scene";
import type {
    ComponentSchemaRegistry,
    FieldSchema,
    ResourceSchema,
    SceneAssetLoader,
    SceneAssetReference,
    SceneDocument,
    SceneFieldValues,
    SceneJsonObject,
    SceneJsonValue,
} from "../../engine/scene";
import type {
    DescribeAssetTypesResult,
    EditorFieldValue,
    EditorResourceDetails,
    ListSettingsResult,
    SetResourceFieldRequest,
} from "../editorProtocol";
import {editorDecodeContext} from "./fieldEditing";
import {encodeEditorFieldValue} from "./entityInspection";

const NO_BUILT_IN_PATHS: readonly string[] = [];

interface PresentResource {
    readonly schema: ResourceSchema;
    readonly resource: Resource;
}

interface DecodedResourceField {
    readonly field: FieldSchema;
    readonly value: unknown;
}

function fieldsOf(resource: Resource): Record<string, unknown> {
    return resource as unknown as Record<string, unknown>;
}

function requireResourceSchema(registry: ComponentSchemaRegistry, typeName: string): ResourceSchema {
    const schema = registry.resourceByName(typeName);
    if (schema === undefined) throw new Error(`No resource type named "${typeName}" is registered`);
    return schema;
}

function requirePresentResource(world: World, registry: ComponentSchemaRegistry, typeName: string): PresentResource {
    const schema = requireResourceSchema(registry, typeName);
    const resource = world.resources.tryGet(schema.ctor);
    if (resource === undefined) throw new Error(`The world holds no ${typeName} resource`);
    return {schema, resource};
}

function requireResourceField(schema: ResourceSchema, key: string): FieldSchema {
    const field = schema.fields.find(candidate => candidate.key === key);
    if (field === undefined) throw new Error(`${schema.name} has no field "${key}"`);
    return field;
}

function dataAssetPathOrNull(resource: Resource): string | null {
    return dataAssetPathOf(resource) ?? null;
}

export function isDataAssetResource(resource: Resource): boolean {
    return dataAssetPathOf(resource) !== undefined;
}

export function describeAssetTypes(registry: ComponentSchemaRegistry): DescribeAssetTypesResult {
    return {
        assetTypes: registry.assetTypes.map(type => ({
            name: type.name,
            fileSuffixes: [...type.fileSuffixes],
            builtInPaths: [...type.builtInPaths ?? NO_BUILT_IN_PATHS],
            dataAsset: registry.resourceByName(type.name) !== undefined,
        })),
    };
}

export function listSettings(world: World, registry: ComponentSchemaRegistry): ListSettingsResult {
    const resources = registry.resourceSchemas
        .map(schema => ({schema, resource: world.resources.tryGet(schema.ctor)}))
        .filter((entry): entry is PresentResource => entry.resource !== undefined)
        .map(({schema, resource}) => ({typeName: schema.name, dataAssetPath: dataAssetPathOrNull(resource)}));
    return {resources};
}

function encodedResourceField(world: World, registry: ComponentSchemaRegistry, present: PresentResource, field: FieldSchema): EditorFieldValue {
    return encodeEditorFieldValue(world, registry, field, fieldsOf(present.resource)[field.key], `${present.schema.name}.${field.key}`);
}

export function defaultResourceFields(registry: ComponentSchemaRegistry, typeName: string): SceneJsonObject {
    const schema = requireResourceSchema(registry, typeName);
    return withDefaultAssets(schema.fields, encodeDataAssetFields(registry, schema.create()));
}

export function resourceDetails(world: World, registry: ComponentSchemaRegistry, typeName: string): EditorResourceDetails {
    const present = requirePresentResource(world, registry, typeName);
    const fields: {[key: string]: EditorFieldValue} = {};
    for (const field of present.schema.fields) fields[field.key] = encodedResourceField(world, registry, present, field);
    return {typeName, dataAssetPath: dataAssetPathOrNull(present.resource), fields};
}

export function resourceAssetReferences(registry: ComponentSchemaRegistry, typeName: string, fields: SceneJsonObject): SceneAssetReference[] {
    const schema = registry.resourceByName(typeName);
    return schema === undefined ? [] : assetReferencesOfFields(schema.fields, {...defaultAssetFields(schema.fields), ...fields});
}

export function editedResourceAssetReferences(registry: ComponentSchemaRegistry, typeName: string, editedFields: SceneJsonObject): SceneAssetReference[] {
    const schema = registry.resourceByName(typeName);
    return schema === undefined ? [] : assetReferencesOfEditedFields(schema.fields, editedFields);
}

function decodedResourceField(world: World, registry: ComponentSchemaRegistry, assets: SceneAssetLoader, schema: ResourceSchema, key: string, encoded: SceneJsonValue): DecodedResourceField {
    const field = requireResourceField(schema, key);
    const path = `${schema.name}.${key}`;
    const value = decodeFieldValue(field, encoded, editorDecodeContext(world, registry, assets), path);
    if (isEntityField(field) && !field.nullable && value === NULL_ENTITY) throw new Error(`${path} cannot be null`);
    return {field, value};
}

export function assignResourceField(world: World, registry: ComponentSchemaRegistry, assets: SceneAssetLoader, request: SetResourceFieldRequest): EditorFieldValue {
    const present = requirePresentResource(world, registry, request.typeName);
    const decoded = decodedResourceField(world, registry, assets, present.schema, request.key, request.value);
    assignFieldValue(present.resource, decoded.field, decoded.value);
    return encodedResourceField(world, registry, present, decoded.field);
}

export function dataAssetPathOfResource(world: World, registry: ComponentSchemaRegistry, typeName: string): string | undefined {
    return dataAssetPathOf(requirePresentResource(world, registry, typeName).resource);
}

export function addResource(world: World, registry: ComponentSchemaRegistry, assets: SceneAssetLoader, typeName: string, fields: SceneJsonObject): EditorResourceDetails {
    const schema = requireResourceSchema(registry, typeName);
    if (world.resources.tryGet(schema.ctor) !== undefined) throw new Error(`The world already holds a ${typeName} resource`);
    const decoded = Object.entries({...defaultAssetFields(schema.fields), ...fields}).map(([key, value]) => decodedResourceField(world, registry, assets, schema, key, value));
    const resource = schema.create();
    for (const {field, value} of decoded) assignFieldValue(resource, field, value);
    world.resources.insert(resource);
    return resourceDetails(world, registry, typeName);
}

export function removeResource(world: World, registry: ComponentSchemaRegistry, typeName: string): EditorResourceDetails {
    const removed = resourceDetails(world, registry, typeName);
    if (removed.dataAssetPath !== null) {
        throw new Error(`${typeName} is loaded from the data asset ${removed.dataAssetPath}; take it out of the project manifest's resources to remove it`);
    }
    world.resources.remove(requireResourceSchema(registry, typeName).ctor);
    return removed;
}

export function withoutDataAssetResources(world: World, registry: ComponentSchemaRegistry, document: SceneDocument): SceneDocument {
    const resources = document.resources;
    if (resources === undefined) return document;
    const kept: {[resourceName: string]: SceneFieldValues} = {};
    let dropped = false;
    for (const name of Object.keys(resources)) {
        const schema = registry.resourceByName(name);
        const resource = schema === undefined ? undefined : world.resources.tryGet(schema.ctor);
        if (resource !== undefined && isDataAssetResource(resource)) {
            dropped = true;
            continue;
        }
        kept[name] = resources[name];
    }
    if (!dropped) return document;
    const stripped: SceneDocument = {...document};
    if (Object.keys(kept).length === 0) delete stripped.resources;
    else stripped.resources = kept;
    return stripped;
}
