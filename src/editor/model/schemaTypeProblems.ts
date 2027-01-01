import {SCHEMA_FIELD_KINDS} from "../../engine/scene/dataAssetSchemaTypes";
import {parseEnumMembers, SCHEMA_IDENTIFIER} from "../../engine/scene/dataAssetSchemaSyntax";
import {isSceneJsonObject} from "../../engine/scene/sceneDocument";
import type {SceneJsonObject} from "../../engine/scene";
import type {SchemaTypeChoice} from "./schemaTypeChoices";

export interface SchemaTypeContext {
    readonly types: SceneJsonObject;
    readonly assetTypes: ReadonlySet<string>;

    engineEnumMembers(name: string): readonly string[] | undefined;
}

const NULLABLE_FIELD_KINDS: ReadonlySet<string> = new Set(["number", "integer", "string"]);
const FIELD_KINDS: ReadonlySet<string> = new Set(SCHEMA_FIELD_KINDS);
const ENUM_NOT_NULLABLE = "An enum cannot be nullable";

function enumMembersProblem(spelledMembers: string): string | undefined {
    try {
        parseEnumMembers(spelledMembers, problem => new Error(problem));
        return undefined;
    } catch (error) {
        return error instanceof Error ? error.message : String(error);
    }
}

function namedProblem(name: string, choice: SchemaTypeChoice, context: SchemaTypeContext): string | undefined {
    if (!SCHEMA_IDENTIFIER.test(name)) return `"${name}" is not a type name`;
    const entry = context.types[name];
    if (entry !== undefined) return choice.nullable && !isSceneJsonObject(entry) ? ENUM_NOT_NULLABLE : undefined;
    if (context.engineEnumMembers(name) === undefined) return `${name} names no entry in types and no engine enum the editor knows`;
    return choice.nullable ? ENUM_NOT_NULLABLE : undefined;
}

export function schemaTypeProblem(choice: SchemaTypeChoice, context: SchemaTypeContext): string | undefined {
    if (choice.nullable && choice.list) return "A list cannot be nullable";
    const base = choice.base;
    switch (base.kind) {
        case "field":
            return choice.nullable && !NULLABLE_FIELD_KINDS.has(base.fieldKind) ? `A ${base.fieldKind} cannot be nullable` : undefined;
        case "asset":
            return context.assetTypes.has(base.assetType) ? undefined : `"${base.assetType}" is not a registered asset type`;
        case "enum":
            return choice.nullable ? ENUM_NOT_NULLABLE : enumMembersProblem(base.members);
        case "named":
            return namedProblem(base.name, choice, context);
        case "struct":
            return choice.nullable ? "An inline struct cannot be nullable; declare it in types to make it nullable" : undefined;
    }
}

export function schemaFieldProblem(key: string, existingFields: readonly string[]): string | undefined {
    if (!SCHEMA_IDENTIFIER.test(key)) return `"${key}" is not a field name: use letters, digits, _ or $, not starting with a digit`;
    if (existingFields.includes(key)) return `${key} is already a field here`;
    return undefined;
}

export function typesEntryNameProblem(name: string, types: SceneJsonObject, assetType: string): string | undefined {
    if (!SCHEMA_IDENTIFIER.test(name)) return `"${name}" is not a type name`;
    if (FIELD_KINDS.has(name)) return `${name} is a field kind`;
    if (name === assetType) return `${name} is this asset's own type`;
    if (types[name] !== undefined) return `${name} is already in types`;
    return undefined;
}

export function enumMembersTextProblem(spelledMembers: string): string | undefined {
    return enumMembersProblem(spelledMembers.trim());
}
