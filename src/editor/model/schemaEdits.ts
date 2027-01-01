import {isSceneJsonObject, sceneJsonEquals} from "../../engine/scene/sceneDocument";
import type {SceneJsonObject, SceneJsonValue} from "../../engine/scene";
import type {FieldRename} from "./resourceFieldRename";
import {schemaFieldPathText, structAt, withStructAt} from "./schemaStructs";
import type {SchemaDocument, SchemaStructPath} from "./schemaStructs";
import {mapStructValues} from "./schemaStructValues";
import {schemaFieldProblem} from "./schemaTypeProblems";
import {convertedValue} from "./schemaValueConversion";
import {defaultValueOf} from "./schemaValueDefaults";
import type {SchemaValueContext} from "./schemaValueDefaults";

export type EngineEnumMembers = (name: string) => readonly string[] | undefined;

export interface SchemaEditResult {
    readonly document: SchemaDocument;
    readonly resetFields: readonly string[];
    readonly renamedField?: FieldRename;
}

export type SchemaEdit = (document: SchemaDocument) => SchemaEditResult;

const NO_RESETS: readonly string[] = [];
const LAST_STRUCT_FIELD_COUNT = 1;

function valueContext(document: SchemaDocument, engineEnumMembers: EngineEnumMembers): SchemaValueContext {
    return {types: document.types, engineEnumMembers};
}

function existingFieldsAt(document: SchemaDocument, at: SchemaStructPath, key: string): SceneJsonObject {
    const struct = structAt(document, at);
    if (struct[key] === undefined) throw new Error(`${schemaFieldPathText(at, key)} is not in the schema`);
    return struct;
}

function failOnProblem(problem: string | undefined): void {
    if (problem !== undefined) throw new Error(problem);
}

function withFieldRenamed(object: SceneJsonObject, key: string, newName: string): SceneJsonObject {
    return Object.fromEntries(Object.entries(object).map(([each, value]) => [each === key ? newName : each, value]));
}

function withoutField(object: SceneJsonObject, key: string): SceneJsonObject {
    return Object.fromEntries(Object.entries(object).filter(([each]) => each !== key));
}

function isNested(at: SchemaStructPath): boolean {
    return at.typesEntry !== undefined || at.keys.length > 0;
}

function edited(document: SchemaDocument, at: SchemaStructPath, editStruct: (struct: SceneJsonObject) => SceneJsonObject, editValue: (value: SceneJsonObject) => SceneJsonObject): SchemaDocument {
    return {...withStructAt(document, at, editStruct), fields: mapStructValues(document, at, editValue)};
}

export function addSchemaField(at: SchemaStructPath, key: string, spelling: SceneJsonValue, engineEnumMembers: EngineEnumMembers): SchemaEdit {
    return document => {
        failOnProblem(schemaFieldProblem(key, Object.keys(structAt(document, at))));
        const value = defaultValueOf(spelling, valueContext(document, engineEnumMembers));
        return {document: edited(document, at, struct => ({...struct, [key]: spelling}), each => ({...each, [key]: value})), resetFields: NO_RESETS};
    };
}

export function removeSchemaField(at: SchemaStructPath, key: string): SchemaEdit {
    return document => {
        const struct = existingFieldsAt(document, at, key);
        if (isNested(at) && Object.keys(struct).length === LAST_STRUCT_FIELD_COUNT) throw new Error(`${key} is the last field of ${schemaFieldPathText(at)}; remove the struct itself instead`);
        return {document: edited(document, at, each => withoutField(each, key), each => withoutField(each, key)), resetFields: NO_RESETS};
    };
}

export function renameSchemaField(at: SchemaStructPath, key: string, newName: string): SchemaEdit {
    return document => {
        const struct = existingFieldsAt(document, at, key);
        if (newName === key) return {document, resetFields: NO_RESETS};
        failOnProblem(schemaFieldProblem(newName, Object.keys(struct)));
        const renamed = edited(document, at, each => withFieldRenamed(each, key, newName), each => withFieldRenamed(each, key, newName));
        return {document: renamed, resetFields: NO_RESETS, ...(isNested(at) ? {} : {renamedField: {from: key, to: newName}})};
    };
}

export function retypeSchemaField(at: SchemaStructPath, key: string, spelling: SceneJsonValue, engineEnumMembers: EngineEnumMembers): SchemaEdit {
    return document => {
        const before = existingFieldsAt(document, at, key)[key];
        const keepsStruct = isSceneJsonObject(before) && isSceneJsonObject(spelling);
        if (keepsStruct || sceneJsonEquals(before, spelling)) return {document, resetFields: NO_RESETS};
        const context = valueContext(document, engineEnumMembers);
        let reset = false;
        const convert = (value: SceneJsonObject): SceneJsonObject => {
            const converted = convertedValue(before, spelling, value[key] ?? null, context);
            reset ||= converted.reset;
            return {...value, [key]: converted.value};
        };
        const result = edited(document, at, struct => ({...struct, [key]: spelling}), convert);
        return {document: result, resetFields: reset ? [schemaFieldPathText(at, key)] : NO_RESETS};
    };
}
