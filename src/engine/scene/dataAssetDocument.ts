import type {Resource} from "../core";
import type {AssetType} from "./assetTypes";
import type {ResourceSchema} from "./fieldSchema";
import {documentError, documentFileText, documentLabel, isSceneJsonObject, versionedDocumentJson} from "./sceneDocument";
import type {SceneFieldValues, SceneJsonObject} from "./sceneDocument";

export const DATA_ASSET_FORMAT = "jsengine-asset";
export const DATA_ASSET_VERSION = 1;
export const DATA_ASSET_FILE_SUFFIX = ".asset.json";

const DATA_ASSET_FILE_SUFFIXES: readonly string[] = [DATA_ASSET_FILE_SUFFIX];
const DATA_ASSET_DOCUMENT_KIND = "Data asset";

export interface DataAssetDocument {
    format: typeof DATA_ASSET_FORMAT;
    version: typeof DATA_ASSET_VERSION;
    type: string;
    fields: SceneFieldValues;
}

const sourcePathByDataAsset = new WeakMap<object, string>();

export function dataAssetPathOf(asset: object): string | undefined {
    return sourcePathByDataAsset.get(asset);
}

export function rememberDataAssetPath(asset: Resource, path: string): void {
    sourcePathByDataAsset.set(asset, path);
}

export function dataAssetLabel(path: string | undefined): string {
    return documentLabel(DATA_ASSET_DOCUMENT_KIND, path);
}

export function dataAssetDocumentError(path: string | undefined, key: string, expectation: string, actual: unknown): Error {
    return documentError(dataAssetLabel(path), key, expectation, actual);
}

export function dataAssetJsonOf(source: unknown, path?: string): SceneJsonObject {
    return versionedDocumentJson(source, dataAssetLabel(path), DATA_ASSET_FORMAT, DATA_ASSET_VERSION);
}

export function parseDataAssetDocument(source: unknown, path?: string): DataAssetDocument {
    const value = dataAssetJsonOf(source, path);
    const type = value.type;
    if (typeof type !== "string" || type.length === 0) throw dataAssetDocumentError(path, "type", "a resource type name", type);
    const fields = value.fields ?? {};
    if (!isSceneJsonObject(fields)) throw dataAssetDocumentError(path, "fields", "an object of field values", fields);
    return {format: DATA_ASSET_FORMAT, version: DATA_ASSET_VERSION, type, fields};
}

export function dataAssetDocumentText(document: DataAssetDocument | SceneJsonObject): string {
    return documentFileText(document);
}

export function newDataAssetDocument(type: string, fields: SceneFieldValues): DataAssetDocument {
    return {format: DATA_ASSET_FORMAT, version: DATA_ASSET_VERSION, type, fields};
}

export function dataAssetType(schema: ResourceSchema): AssetType<Resource> {
    return {
        name: schema.name,
        valueName: schema.name,
        fileSuffixes: DATA_ASSET_FILE_SUFFIXES,
        isAsset: (value): value is Resource => value instanceof schema.ctor,
        load: (path, loader) => loader.loadDataAsset(path, schema.ctor),
        pathOf: asset => dataAssetPathOf(asset),
    };
}
