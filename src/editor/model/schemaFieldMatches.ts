import {parseEnumMembers} from "../../engine/scene/dataAssetSchemaSyntax";
import type {DataAssetHeader} from "../../engine/scene/dataAssetSchemaDocument";
import {isSceneJsonObject} from "../../engine/scene/sceneDocument";
import type {SceneJsonObject, SceneJsonValue} from "../../engine/scene";
import type {EditorFieldDescription, EditorFieldTypeDescription, EditorResourceDescription} from "../editorProtocol";
import {baseOfText, isListSpelling, isNullableText, withoutNullable} from "./schemaTypeChoices";

const NO_TYPES: SceneJsonObject = {};

function memberNamesOf(spelledMembers: string): readonly string[] | undefined {
    try {
        return parseEnumMembers(spelledMembers, problem => new Error(problem)).map(member => member.name);
    } catch {
        return undefined;
    }
}

function sameNames(a: readonly string[], b: readonly string[] | undefined): boolean {
    return b !== undefined && a.length === b.length && a.every((name, index) => name === b[index]);
}

function nullableMatches(field: EditorFieldTypeDescription, nullable: boolean): boolean {
    return ("nullable" in field && field.nullable === true) === nullable;
}

function structMatches(struct: SceneJsonObject, types: SceneJsonObject, fields: readonly EditorFieldDescription[]): boolean {
    const keys = Object.keys(struct);
    return keys.length === fields.length && fields.every(field => spellingMatchesField(struct[field.key], types, field));
}

function namedMatches(name: string, nullable: boolean, types: SceneJsonObject, field: EditorFieldTypeDescription): boolean {
    const entry = types[name];
    if (isSceneJsonObject(entry)) return field.kind === "struct" && nullableMatches(field, nullable) && structMatches(entry, types, field.fields);
    if (typeof entry === "string") return spellingMatchesField(entry, types, field);
    return field.kind === "enum";
}

function textMatches(spelling: string, types: SceneJsonObject, field: EditorFieldTypeDescription): boolean {
    const nullable = isNullableText(spelling);
    const base = baseOfText(withoutNullable(spelling));
    switch (base.kind) {
        case "field":
            return field.kind === base.fieldKind && nullableMatches(field, nullable);
        case "asset":
            return field.kind === "asset" && field.assetType === base.assetType;
        case "enum":
            return field.kind === "enum" && sameNames(field.enumNames, memberNamesOf(base.members));
        case "named":
            return namedMatches(base.name, nullable, types, field);
        case "struct":
            return false;
    }
}

export function spellingMatchesField(spelling: SceneJsonValue | undefined, types: SceneJsonObject, field: EditorFieldTypeDescription): boolean {
    if (spelling === undefined) return false;
    if (isListSpelling(spelling)) return field.kind === "list" && spellingMatchesField(spelling[0], types, field.element);
    if (isSceneJsonObject(spelling)) return field.kind === "struct" && structMatches(spelling, types, field.fields);
    return typeof spelling === "string" && textMatches(spelling, types, field);
}

export function editableFieldsOf(header: DataAssetHeader, description: EditorResourceDescription): readonly EditorFieldDescription[] {
    const schema = header.schema;
    if (schema === undefined) return description.fields;
    return description.fields.filter(field => spellingMatchesField(schema[field.key], header.types ?? NO_TYPES, field));
}
