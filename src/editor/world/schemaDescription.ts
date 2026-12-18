import type {World} from "../../engine/core";
import {categoryOf, defaultAssetJsonOf, defaultFieldValue, encodeFieldValue, inferComponentSchema, isSceneJsonObject, withDefaultAssets} from "../../engine/scene";
import type {ComponentSchema, ComponentSchemaRegistry, FieldEncodeContext, FieldSchema, FieldType, SceneJsonValue, StructFieldType} from "../../engine/scene";
import type {
    DescribeSchemasResult,
    EditorComponentDescription,
    EditorFieldDescription,
    EditorFieldTypeDescription,
    StructFieldDescription,
} from "../editorProtocol";
import {unregisteredComponentTypes} from "./entityInspection";

const UNENCODABLE_DEFAULT: SceneJsonValue = null;
const LIST_ELEMENT_PATH_SUFFIX = "[]";

function ignore(): void {
}

function withoutUndefined<T extends object>(value: T): T {
    return Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== undefined)) as T;
}

function defaultValueEncoding(registry: ComponentSchemaRegistry): FieldEncodeContext {
    return {sceneIdOf: () => undefined, reportDanglingEntity: ignore, reportUnsavedAsset: ignore, fieldTypes: registry};
}

export function encodedDefaultValue(registry: ComponentSchemaRegistry, type: FieldType, path: string): SceneJsonValue {
    const defaultAsset = defaultAssetJsonOf(type);
    if (defaultAsset !== undefined) return defaultAsset;
    try {
        const encoded = encodeFieldValue(type, defaultFieldValue(type, registry, path), defaultValueEncoding(registry), path);
        return type.kind === "struct" && isSceneJsonObject(encoded) ? withDefaultAssets(type.fields, encoded) : encoded;
    } catch {
        return UNENCODABLE_DEFAULT;
    }
}

function describeFieldType(registry: ComponentSchemaRegistry, type: FieldType, path: string): EditorFieldTypeDescription {
    switch (type.kind) {
        case "number":
            return withoutUndefined({kind: type.kind, nullable: type.nullable, uncapped: type.uncapped, typeName: type.typeName, options: type.options});
        case "integer":
            return withoutUndefined({kind: type.kind, nullable: type.nullable, typeName: type.typeName, options: type.options});
        case "string":
            return withoutUndefined({kind: type.kind, nullable: type.nullable, typeName: type.typeName});
        case "entity":
            return {kind: type.kind, nullable: type.nullable};
        case "enum":
            return withoutUndefined({kind: type.kind, enumNames: type.members.map(member => member.name), typeName: type.typeName});
        case "asset": {
            const editableStruct = registry.assetType(type.assetType)?.inline?.editableStruct?.();
            const described = withoutUndefined({kind: type.kind, assetType: type.assetType, defaultPath: type.defaultPath});
            if (editableStruct === undefined) return described;
            return {...described, editableStruct: describeStructType(registry, editableStruct, path)};
        }
        case "list": {
            const elementPath = path + LIST_ELEMENT_PATH_SUFFIX;
            return {kind: type.kind, element: describeFieldType(registry, type.element, elementPath), elementDefault: encodedDefaultValue(registry, type.element, elementPath)};
        }
        case "struct":
            return describeStructType(registry, type, path);
        case "custom":
            return {kind: type.kind, typeName: type.typeName};
        default:
            return {kind: type.kind};
    }
}

function describeStructType(registry: ComponentSchemaRegistry, type: StructFieldType, path: string): StructFieldDescription {
    const presentDefault = type.nullable === true ? encodedDefaultValue(registry, {...type, nullable: false}, path) : undefined;
    return withoutUndefined({kind: type.kind, nullable: type.nullable, typeName: type.typeName, fields: describeFields(registry, type.fields, path), presentDefault});
}

export function describeFields(registry: ComponentSchemaRegistry, fields: readonly FieldSchema[], ownerPath: string): EditorFieldDescription[] {
    return fields.map(field => ({key: field.key, ...describeFieldType(registry, field, `${ownerPath}.${field.key}`)}));
}

function describeComponent(registry: ComponentSchemaRegistry, schema: ComponentSchema): EditorComponentDescription {
    return {
        typeName: schema.name,
        persistence: schema.persistence,
        fields: describeFields(registry, schema.fields, schema.name),
        inferred: schema.inferred === true,
        category: categoryOf(schema),
    };
}

export function describeSchemas(world: World, registry: ComponentSchemaRegistry): DescribeSchemasResult {
    const inferred = [...unregisteredComponentTypes(world, registry).values()]
        .map(instance => inferComponentSchema(instance))
        .sort((a, b) => a.name.localeCompare(b.name));
    return {
        components: [...registry.schemas, ...inferred].map(schema => describeComponent(registry, schema)),
        resources: registry.resourceSchemas.map(schema => withoutUndefined({typeName: schema.name, fields: describeFields(registry, schema.fields, schema.name), category: schema.category})),
    };
}
