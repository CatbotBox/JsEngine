import {isSceneJsonObject, sceneJsonEquals} from "../../engine/scene/sceneDocument";
import type {SceneJsonObject, SceneJsonValue} from "../../engine/scene";
import type {FieldRename} from "./resourceFieldRename";
import {schemaKeyPathText, structAt, withStructAt} from "./schemaStructs";
import type {SchemaDocument, SchemaStructPath} from "./schemaStructs";
import {mapStructValues} from "./schemaStructValues";
import {schemaKeyProblem} from "./schemaTypeProblems";
import {convertedValue} from "./schemaValueConversion";
import {defaultValueOf} from "./schemaValueDefaults";
import type {SchemaValueContext} from "./schemaValueDefaults";

export type EngineEnumMembers = (name: string) => readonly string[] | undefined;

export interface SchemaEditResult {
    readonly document: SchemaDocument;
    readonly resetKeys: readonly string[];
    readonly renamedField?: FieldRename;
}

export type SchemaEdit = (document: SchemaDocument) => SchemaEditResult;

const NO_RESETS: readonly string[] = [];
const LAST_STRUCT_KEY_COUNT = 1;

function valueContext(document: SchemaDocument, engineEnumMembers: EngineEnumMembers): SchemaValueContext {
    return {types: document.types, engineEnumMembers};
}

function existingKeysAt(document: SchemaDocument, at: SchemaStructPath, key: string): SceneJsonObject {
    const struct = structAt(document, at);
    if (struct[key] === undefined) throw new Error(`${schemaKeyPathText(at, key)} is not in the schema`);
    return struct;
}

function failOnProblem(problem: string | undefined): void {
    if (problem !== undefined) throw new Error(problem);
}

function renamedKey(object: SceneJsonObject, key: string, newKey: string): SceneJsonObject {
    return Object.fromEntries(Object.entries(object).map(([each, value]) => [each === key ? newKey : each, value]));
}

function withoutKey(object: SceneJsonObject, key: string): SceneJsonObject {
    return Object.fromEntries(Object.entries(object).filter(([each]) => each !== key));
}

function isNested(at: SchemaStructPath): boolean {
    return at.typesEntry !== undefined || at.keys.length > 0;
}

function edited(document: SchemaDocument, at: SchemaStructPath, editStruct: (struct: SceneJsonObject) => SceneJsonObject, editValue: (value: SceneJsonObject) => SceneJsonObject): SchemaDocument {
    return {...withStructAt(document, at, editStruct), fields: mapStructValues(document, at, editValue)};
}

export function addSchemaKey(at: SchemaStructPath, key: string, spelling: SceneJsonValue, engineEnumMembers: EngineEnumMembers): SchemaEdit {
    return document => {
        failOnProblem(schemaKeyProblem(key, Object.keys(structAt(document, at))));
        const value = defaultValueOf(spelling, valueContext(document, engineEnumMembers));
        return {document: edited(document, at, struct => ({...struct, [key]: spelling}), each => ({...each, [key]: value})), resetKeys: NO_RESETS};
    };
}

export function removeSchemaKey(at: SchemaStructPath, key: string): SchemaEdit {
    return document => {
        const struct = existingKeysAt(document, at, key);
        if (isNested(at) && Object.keys(struct).length === LAST_STRUCT_KEY_COUNT) throw new Error(`${key} is the last key of ${schemaKeyPathText(at)}; remove the struct itself instead`);
        return {document: edited(document, at, each => withoutKey(each, key), each => withoutKey(each, key)), resetKeys: NO_RESETS};
    };
}

export function renameSchemaKey(at: SchemaStructPath, key: string, newKey: string): SchemaEdit {
    return document => {
        const struct = existingKeysAt(document, at, key);
        if (newKey === key) return {document, resetKeys: NO_RESETS};
        failOnProblem(schemaKeyProblem(newKey, Object.keys(struct)));
        const renamed = edited(document, at, each => renamedKey(each, key, newKey), each => renamedKey(each, key, newKey));
        return {document: renamed, resetKeys: NO_RESETS, ...(isNested(at) ? {} : {renamedField: {from: key, to: newKey}})};
    };
}

export function retypeSchemaKey(at: SchemaStructPath, key: string, spelling: SceneJsonValue, engineEnumMembers: EngineEnumMembers): SchemaEdit {
    return document => {
        const before = existingKeysAt(document, at, key)[key];
        const keepsStruct = isSceneJsonObject(before) && isSceneJsonObject(spelling);
        if (keepsStruct || sceneJsonEquals(before, spelling)) return {document, resetKeys: NO_RESETS};
        const context = valueContext(document, engineEnumMembers);
        let reset = false;
        const convert = (value: SceneJsonObject): SceneJsonObject => {
            const converted = convertedValue(before, spelling, value[key] ?? null, context);
            reset ||= converted.reset;
            return {...value, [key]: converted.value};
        };
        const result = edited(document, at, struct => ({...struct, [key]: spelling}), convert);
        return {document: result, resetKeys: reset ? [schemaKeyPathText(at, key)] : NO_RESETS};
    };
}
