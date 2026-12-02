import {DATA_ASSET_FORMAT, DATA_ASSET_VERSION, dataAssetDocumentError, migrateDataAssetJson, parseDataAssetDocument} from "./dataAssetDocument";
import type {DataAssetDocument} from "./dataAssetDocument";
import {isSceneJsonObject} from "./sceneDocument";
import type {SceneFieldValues, SceneJsonObject} from "./sceneDocument";

export interface DataAssetSchemaBlocks {
    readonly types?: SceneJsonObject;
    readonly schema?: SceneJsonObject;
}

export interface DataAssetHeader extends DataAssetSchemaBlocks {
    readonly type: string;
}

export interface TypedDataAssetDocument extends DataAssetDocument, DataAssetSchemaBlocks {
}

export function dataAssetDocumentWithFields(header: DataAssetHeader, fields: SceneFieldValues): TypedDataAssetDocument {
    const types = header.types === undefined ? {} : {types: header.types};
    const schema = header.schema === undefined ? {} : {schema: header.schema};
    return {format: DATA_ASSET_FORMAT, version: DATA_ASSET_VERSION, type: header.type, ...types, ...schema, fields};
}

export function parseDataAssetDocumentWithSchema(source: unknown, path?: string): TypedDataAssetDocument {
    const value = migrateDataAssetJson(source, path);
    const {type, fields} = parseDataAssetDocument(value, path);
    const {types, schema} = value;
    if (types !== undefined && !isSceneJsonObject(types)) throw dataAssetDocumentError(path, "types", "an object of named types", types);
    if (schema !== undefined && !isSceneJsonObject(schema)) throw dataAssetDocumentError(path, "schema", "an object of field types", schema);
    return dataAssetDocumentWithFields({type, types, schema}, fields);
}
