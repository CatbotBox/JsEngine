import {parseEnumMembers} from "../../engine/scene/dataAssetSchemaSyntax";
import type {SchemaFieldKind} from "../../engine/scene/dataAssetSchemaTypes";
import {defaultFieldValue} from "../../engine/scene/fieldDefaults";
import type {FieldType} from "../../engine/scene/fieldSchema";
import {encodeFieldValue} from "../../engine/scene/fieldValueCodec";
import type {FieldEncodeContext} from "../../engine/scene/fieldValueCodec";
import {isSceneJsonObject} from "../../engine/scene/sceneDocument";
import type {SceneJsonObject, SceneJsonValue} from "../../engine/scene";
import {baseOfText, isListSpelling, isNullableText, withoutNullable} from "./schemaTypeChoices";
import type {SchemaBase} from "./schemaTypeChoices";

export interface SchemaValueContext {
    readonly types: SceneJsonObject;

    engineEnumMembers(name: string): readonly string[] | undefined;
}

const NO_VALUE: SceneJsonValue = null;
const NO_ENTITIES = (): undefined => undefined;
const IGNORE = (): void => undefined;
const PLAIN_ENCODING: FieldEncodeContext = {sceneIdOf: NO_ENTITIES, reportDanglingEntity: IGNORE, reportUnsavedAsset: IGNORE};

function fieldKindDefault(kind: SchemaFieldKind): SceneJsonValue {
    const type = {kind, nullable: false} as FieldType;
    return encodeFieldValue(type, defaultFieldValue(type), PLAIN_ENCODING, kind);
}

function firstEnumMember(spelledMembers: string): string {
    return parseEnumMembers(spelledMembers, problem => new Error(problem))[0].name;
}

function namedDefault(name: string, context: SchemaValueContext): SceneJsonValue {
    const entry = context.types[name];
    if (entry !== undefined) return defaultValueOf(entry, context);
    const members = context.engineEnumMembers(name);
    if (members === undefined || members.length === 0) throw new Error(`${name} names no entry in types and no engine enum the editor knows`);
    return members[0];
}

function baseDefault(base: SchemaBase, context: SchemaValueContext): SceneJsonValue {
    switch (base.kind) {
        case "field":
            return fieldKindDefault(base.fieldKind);
        case "asset":
            return NO_VALUE;
        case "enum":
            return firstEnumMember(base.members);
        case "named":
            return namedDefault(base.name, context);
        case "struct":
            return {};
    }
}

export function defaultValueOf(spelling: SceneJsonValue, context: SchemaValueContext): SceneJsonValue {
    if (isListSpelling(spelling)) return [];
    if (isSceneJsonObject(spelling)) {
        const value: SceneJsonObject = {};
        for (const key of Object.keys(spelling)) value[key] = defaultValueOf(spelling[key], context);
        return value;
    }
    if (typeof spelling !== "string") throw new Error(`${JSON.stringify(spelling)} is not a type spelling`);
    if (isNullableText(spelling)) return NO_VALUE;
    return baseDefault(baseOfText(withoutNullable(spelling)), context);
}
