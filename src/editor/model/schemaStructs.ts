import {isSceneJsonObject} from "../../engine/scene/sceneDocument";
import type {SceneJsonObject, SceneJsonValue} from "../../engine/scene";
import {isListSpelling} from "./schemaTypeChoices";

export interface SchemaDocument {
    readonly type: string;
    readonly types: SceneJsonObject;
    readonly schema: SceneJsonObject;
    readonly fields: SceneJsonObject;
}

export interface SchemaStructPath {
    readonly typesEntry?: string;
    readonly keys: readonly string[];
}

export const SCHEMA_ROOT: SchemaStructPath = {keys: []};

const SCHEMA_BLOCK = "schema";
const TYPES_BLOCK = "types";
const FIELD_SEPARATOR = ".";

export function schemaFieldPathText(at: SchemaStructPath, key?: string): string {
    const block = at.typesEntry === undefined ? [SCHEMA_BLOCK] : [TYPES_BLOCK, at.typesEntry];
    return [...block, ...at.keys, ...(key === undefined ? [] : [key])].join(FIELD_SEPARATOR);
}

export function inlineStructOf(spelling: SceneJsonValue | undefined): SceneJsonObject | undefined {
    if (spelling === undefined) return undefined;
    if (isListSpelling(spelling)) return inlineStructOf(spelling[0]);
    return isSceneJsonObject(spelling) ? spelling : undefined;
}

export function childStructPath(at: SchemaStructPath, key: string): SchemaStructPath {
    return {...at, keys: [...at.keys, key]};
}

export function structAt(document: SchemaDocument, at: SchemaStructPath): SceneJsonObject {
    let struct = inlineStructOf(at.typesEntry === undefined ? document.schema : document.types[at.typesEntry]);
    for (const key of at.keys) struct = inlineStructOf(struct?.[key]);
    if (struct === undefined) throw new Error(`${schemaFieldPathText(at)} is not a struct in this schema`);
    return struct;
}

function withInlineStruct(spelling: SceneJsonValue, update: (struct: SceneJsonObject) => SceneJsonObject): SceneJsonValue {
    if (isListSpelling(spelling)) return [withInlineStruct(spelling[0], update)];
    if (isSceneJsonObject(spelling)) return update(spelling);
    throw new Error(`${JSON.stringify(spelling)} is not a struct`);
}

function withStructIn(struct: SceneJsonObject, keys: readonly string[], update: (struct: SceneJsonObject) => SceneJsonObject): SceneJsonObject {
    if (keys.length === 0) return update(struct);
    const [key, ...rest] = keys;
    return {...struct, [key]: withInlineStruct(struct[key], inner => withStructIn(inner, rest, update))};
}

export function withStructAt(document: SchemaDocument, at: SchemaStructPath, update: (struct: SceneJsonObject) => SceneJsonObject): SchemaDocument {
    if (at.typesEntry === undefined) return {...document, schema: withStructIn(document.schema, at.keys, update)};
    const entry = structAt(document, {typesEntry: at.typesEntry, keys: []});
    return {...document, types: {...document.types, [at.typesEntry]: withStructIn(entry, at.keys, update)}};
}
