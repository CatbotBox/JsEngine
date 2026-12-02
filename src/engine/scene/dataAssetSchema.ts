import type {TypedDataAssetDocument} from "./dataAssetSchemaDocument";
import {SchemaSpellingReader} from "./dataAssetSchemaSpelling";
import {schemaError} from "./dataAssetSchemaSyntax";
import type {DataAssetSchema, DataAssetSchemaOptions, SchemaField, SchemaType} from "./dataAssetSchemaTypes";
import {isSceneJsonObject} from "./sceneDocument";
import type {SceneJsonObject, SceneJsonValue} from "./sceneDocument";

const MEMBER_SEPARATOR = ".";
const NO_TYPES: SceneJsonObject = {};

function checkFields(fields: readonly SchemaField[], values: SceneJsonObject, prefix: string, options: DataAssetSchemaOptions): void {
    for (const key of Object.keys(values)) {
        if (!fields.some(field => field.key === key)) throw schemaError(options.path, `fields.${prefix}${key}`, "is not in the schema");
    }
    for (const field of fields) {
        const value = values[field.key];
        if (value === undefined) throw schemaError(options.path, `schema.${prefix}${field.key}`, "has no value in fields");
        checkValue(field, value, prefix + field.key, options);
    }
}

function checkValue(type: SchemaType, value: SceneJsonValue, keyPath: string, options: DataAssetSchemaOptions): void {
    if (type.kind === "struct") {
        if (value === null && type.nullable) return;
        if (!isSceneJsonObject(value)) throw schemaError(options.path, `fields.${keyPath}`, "must be an object, as its schema is a struct");
        checkFields(type.fields, value, keyPath + MEMBER_SEPARATOR, options);
    }
    if (type.kind === "list") {
        if (!Array.isArray(value)) throw schemaError(options.path, `fields.${keyPath}`, "must be a list, as its schema is a list");
        value.forEach((element, index) => checkValue(type.element, element, `${keyPath}[${index}]`, options));
    }
}

export function parseDataAssetSchema(document: TypedDataAssetDocument, options: DataAssetSchemaOptions): DataAssetSchema | undefined {
    if (document.schema === undefined) {
        if (document.types !== undefined) throw schemaError(options.path, "types", "is read only alongside a schema block");
        return undefined;
    }
    const reader = new SchemaSpellingReader(document.types ?? NO_TYPES, options);
    const types = reader.namedTypes();
    const fields = reader.fieldsOf(document.schema, "schema");
    checkFields(fields, document.fields, "", options);
    return {type: document.type, types, fields};
}
