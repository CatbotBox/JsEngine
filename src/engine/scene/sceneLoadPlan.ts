import type {Component, Entity, Resource, World} from "../core";
import {ComponentType} from "../core/componentType";
import {NULL_ENTITY} from "../core/entity";
import type {AnyCT} from "../util/tokenUtils";
import type {SpriteImage} from "../rendering/2d/spriteImage";
import type {ComponentSchema, FieldSchema, ResourceSchema} from "./fieldSchema";
import {hasEntityFields, isEntityField, refersToEntities} from "./fieldSchema";
import type {ComponentSchemaRegistry} from "./componentSchemaRegistry";
import {authoredOrDefaultJson} from "./fieldDefaults";
import {decodeFieldValue, encodeFieldValue, readSceneEntityId} from "./fieldValueCodec";
import {assignFieldValue} from "./fieldAssignment";
import type {FieldDecodeContext, FieldEncodeContext} from "./fieldValueCodec";
import type {SceneAssetLoader} from "./sceneAssets";
import {sceneJsonEquals} from "./sceneDocument";
import type {SceneDocument, SceneFieldValues, SceneJsonValue} from "./sceneDocument";
import {componentPath, resourcePath} from "./sceneDocumentPaths";
import type {LoadReportBuilder, SceneLoadReport} from "./sceneReports";
import {DEFAULT_SCHEMA_CHANGE_POLICY} from "./schemaChanges";
import type {SchemaChangePolicy} from "./schemaChanges";
import {unregisteredTypeMessage} from "./unregisteredType";

export type UnknownComponentTypePolicy = "throw" | "skip";

export interface SceneLoadOptions {
    readonly assets?: SceneAssetLoader;
    readonly unknownComponentTypes?: UnknownComponentTypePolicy;
    readonly schemaChanges?: SchemaChangePolicy;
}

export interface SceneLoadResult {
    readonly entities: readonly Entity[];
    readonly report: SceneLoadReport;
}

const DEFAULT_UNKNOWN_COMPONENT_TYPE_POLICY: UnknownComponentTypePolicy = "throw";

export interface PlannedValueField {
    readonly field: FieldSchema;
    readonly json: SceneJsonValue;
    readonly path: string;
}

export interface PlannedEntityField {
    readonly field: FieldSchema;
    readonly json: SceneJsonValue;
    readonly path: string;
}

export interface PlannedComponent {
    readonly schema: ComponentSchema;
    readonly type: AnyCT;
    readonly path: string;
    readonly refersToEntities: boolean;
    readonly valueFields: readonly PlannedValueField[];
    readonly entityFields: readonly PlannedEntityField[];
}

export interface PlannedResource {
    readonly schema: ResourceSchema;
    readonly path: string;
    readonly valueFields: readonly PlannedValueField[];
    readonly entityFields: readonly PlannedEntityField[];
}

export interface DecodedField {
    readonly field: FieldSchema;
    readonly value: unknown;
}

export interface PreparedComponent {
    readonly planned: PlannedComponent;
    readonly values: readonly DecodedField[];
}

export interface PreparedResource {
    readonly planned: PlannedResource;
    readonly values: readonly DecodedField[];
}

export function fieldsOf(target: Component | Resource): Record<string, unknown> {
    return target as unknown as Record<string, unknown>;
}

export function ignore(): void {
}

function planFieldGroup(
    typeName: string,
    fields: readonly FieldSchema[],
    json: SceneFieldValues,
    path: string,
    options: SceneLoadOptions,
    report: LoadReportBuilder,
    validation: FieldDecodeContext,
): {valueFields: PlannedValueField[], entityFields: PlannedEntityField[]} {
    const policy = options.schemaChanges ?? DEFAULT_SCHEMA_CHANGE_POLICY;
    const unknownKeys = Object.keys(json).filter(key => !fields.some(field => field.key === key));
    if (policy === "strict" && unknownKeys.length > 0) {
        throw new Error(`Scene document: ${path}: ${typeName} has no field${unknownKeys.length === 1 ? "" : "s"} ${unknownKeys.map(key => JSON.stringify(key)).join(", ")}`);
    }
    if (policy === "report") report.schemaChanges.add(typeName, fields.filter(field => json[field.key] === undefined).map(field => field.key), unknownKeys);
    const valueFields: PlannedValueField[] = [];
    const entityFields: PlannedEntityField[] = [];
    for (const field of fields) {
        const value = authoredOrDefaultJson(field, json[field.key]);
        if (value === undefined) continue;
        const fieldPath = `${path}.${field.key}`;
        if (!refersToEntities(field)) {
            valueFields.push({field, json: value, path: fieldPath});
            continue;
        }
        if (isEntityField(field)) readSceneEntityId(value, fieldPath);
        else decodeFieldValue(field, value, validation, fieldPath);
        entityFields.push({field, json: value, path: fieldPath});
    }
    return {valueFields, entityFields};
}

export function planComponents(registry: ComponentSchemaRegistry, document: SceneDocument, options: SceneLoadOptions, report: LoadReportBuilder): PlannedComponent[][] {
    const policy = options.unknownComponentTypes ?? DEFAULT_UNKNOWN_COMPONENT_TYPE_POLICY;
    const validation = valueDecodeContext(registry, options, report);
    return document.entities.map((record, index) => {
        const planned: PlannedComponent[] = [];
        for (const componentName of Object.keys(record.components)) {
            const path = componentPath(index, componentName);
            const schema = registry.byName(componentName);
            if (schema === undefined) {
                if (registry.isOtherBackendTypeName(componentName)) continue;
                if (policy === "skip") {
                    report.skipped.add(componentName);
                    continue;
                }
                throw new Error(`Scene document: ${path}: ${unregisteredTypeMessage("component", componentName)}`);
            }
            if (schema.persistence === "implied") continue;
            const {valueFields, entityFields} = planFieldGroup(componentName, schema.fields, record.components[componentName], path, options, report, validation);
            planned.push({
                schema,
                type: ComponentType.of(schema.ctor),
                path,
                refersToEntities: hasEntityFields(schema),
                valueFields,
                entityFields,
            });
        }
        return planned;
    });
}

export function planResources(registry: ComponentSchemaRegistry, document: SceneDocument, options: SceneLoadOptions, report: LoadReportBuilder): PlannedResource[] {
    const resources = document.resources;
    if (resources === undefined) return [];
    const policy = options.unknownComponentTypes ?? DEFAULT_UNKNOWN_COMPONENT_TYPE_POLICY;
    const validation = valueDecodeContext(registry, options, report);
    const planned: PlannedResource[] = [];
    for (const resourceName of Object.keys(resources)) {
        const path = resourcePath(resourceName);
        const schema = registry.resourceByName(resourceName);
        if (schema === undefined) {
            if (registry.isOtherBackendTypeName(resourceName)) continue;
            if (policy === "skip") {
                report.skippedResources.add(resourceName);
                continue;
            }
            throw new Error(`Scene document: ${path}: ${unregisteredTypeMessage("resource", resourceName)}`);
        }
        const {valueFields, entityFields} = planFieldGroup(resourceName, schema.fields, resources[resourceName], path, options, report, validation);
        planned.push({schema, path, valueFields, entityFields});
    }
    return planned;
}

export function valueDecodeContext(registry: ComponentSchemaRegistry, options: SceneLoadOptions, report: LoadReportBuilder): FieldDecodeContext {
    const context: FieldDecodeContext = {
        entityOf: () => undefined,
        reportDanglingEntity: ignore,
        assets: options.assets,
        inlineSpriteImages: new Map<string, SpriteImage>(),
        fieldTypes: registry,
    };
    const reportsSchemaChanges = (options.schemaChanges ?? DEFAULT_SCHEMA_CHANGE_POLICY) === "report";
    if (!reportsSchemaChanges) return context;
    return {...context, reportSchemaChange: (typeName, addedKeys, removedKeys) => report.schemaChanges.add(typeName, addedKeys, removedKeys)};
}

export function decodeValueFields(fields: readonly PlannedValueField[], context: FieldDecodeContext): DecodedField[] {
    return fields.map(planned => ({field: planned.field, value: decodeFieldValue(planned.field, planned.json, context, planned.path)}));
}

export function prepare(planned: PlannedComponent, context: FieldDecodeContext): PreparedComponent {
    return {planned, values: decodeValueFields(planned.valueFields, context)};
}

export function prepareResource(planned: PlannedResource, context: FieldDecodeContext): PreparedResource {
    return {planned, values: decodeValueFields(planned.valueFields, context)};
}

export function instantiate(prepared: PreparedComponent): Component {
    const component = prepared.planned.schema.create();
    for (const {field, value} of prepared.values) assignFieldValue(component, field, value);
    return component;
}

export function referenceContext(document: SceneDocument, entities: readonly Entity[], report: LoadReportBuilder, values: FieldDecodeContext): FieldDecodeContext {
    const indexBySceneId = new Map<number, number>();
    document.entities.forEach((record, index) => indexBySceneId.set(record.id, index));
    return {
        ...values,
        entityOf: sceneId => {
            const index = indexBySceneId.get(sceneId);
            return index === undefined ? undefined : entities[index];
        },
        reportDanglingEntity: path => report.danglingEntityRefs.push(path),
    };
}

export function decodeEntityFields(fields: readonly PlannedEntityField[], context: FieldDecodeContext): DecodedField[] {
    return fields.map(reference => ({
        field: reference.field,
        value: decodeFieldValue(reference.field, reference.json, context, reference.path),
    }));
}

export function missesRequiredEntity(schema: ComponentSchema, component: Component): boolean {
    const fields = fieldsOf(component);
    return schema.fields.some(field => isEntityField(field) && !field.nullable && fields[field.key] === NULL_ENTITY);
}

export function instantiateReferring(prepared: PreparedComponent, context: FieldDecodeContext, report: LoadReportBuilder): Component | undefined {
    const component = instantiate(prepared);
    for (const {field, value} of decodeEntityFields(prepared.planned.entityFields, context)) assignFieldValue(component, field, value);
    if (!missesRequiredEntity(prepared.planned.schema, component)) return component;
    report.droppedComponents.push(prepared.planned.path);
    return undefined;
}

export function assignResourceFields(world: World, prepared: PreparedResource, references: FieldDecodeContext, comparison: FieldEncodeContext | undefined): void {
    const schema = prepared.planned.schema;
    const resource = world.resources.tryGet(schema.ctor) ?? world.resources.insert(schema.create());
    const current = fieldsOf(resource);
    const jsonByKey = new Map(prepared.planned.valueFields.map(field => [field.field.key, field]));
    for (const {field, value} of prepared.values) {
        const planned = jsonByKey.get(field.key)!;
        if (comparison !== undefined && encodesTo(field, current[field.key], planned.json, comparison, planned.path)) continue;
        assignFieldValue(resource, field, value);
    }
    for (const {field, value} of decodeEntityFields(prepared.planned.entityFields, references)) {
        if (current[field.key] !== value) current[field.key] = value;
    }
}

export function encodesTo(field: FieldSchema, current: unknown, json: SceneJsonValue, context: FieldEncodeContext, path: string): boolean {
    try {
        return sceneJsonEquals(encodeFieldValue(field, current, context, path), json);
    } catch {
        return false;
    }
}
