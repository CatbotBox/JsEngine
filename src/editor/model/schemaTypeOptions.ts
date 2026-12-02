import {SCHEMA_FIELD_KINDS} from "../../engine/scene/dataAssetSchemaTypes";
import type {SceneJsonObject} from "../../engine/scene";
import type {EditorFieldTypeDescription} from "../editorProtocol";
import type {SchemaBase} from "./schemaTypeChoices";

export type SchemaTypeGroup = "Field kinds" | "Assets" | "Types" | "Other";

export interface SchemaTypeOption {
    readonly label: string;
    readonly group: SchemaTypeGroup;
    readonly base: SchemaBase;
}

export interface DescribedFields {
    readonly fields: readonly EditorFieldTypeDescription[];
}

export const INLINE_ENUM_LABEL = "Enum…";
export const ENGINE_ENUM_LABEL = "Engine enum…";
export const STRUCT_OPTION_LABEL = "Struct…";

const NO_NAME = "";
const NOT_FOUND = -1;

function collectEnums(field: EditorFieldTypeDescription, found: Map<string, readonly string[]>): void {
    if (field.kind === "enum" && field.typeName !== undefined && !found.has(field.typeName)) found.set(field.typeName, field.enumNames);
    else if (field.kind === "list") collectEnums(field.element, found);
    else if (field.kind === "struct") for (const member of field.fields) collectEnums(member, found);
}

export function namedEnumMembers(descriptions: Iterable<DescribedFields>): ReadonlyMap<string, readonly string[]> {
    const found = new Map<string, readonly string[]>();
    for (const description of descriptions) for (const field of description.fields) collectEnums(field, found);
    return found;
}

export function schemaTypeOptions(types: SceneJsonObject, assetTypes: readonly string[]): SchemaTypeOption[] {
    return [
        ...SCHEMA_FIELD_KINDS.map((fieldKind): SchemaTypeOption => ({label: fieldKind, group: "Field kinds", base: {kind: "field", fieldKind}})),
        ...assetTypes.map((assetType): SchemaTypeOption => ({label: `asset<${assetType}>`, group: "Assets", base: {kind: "asset", assetType}})),
        ...Object.keys(types).map((name): SchemaTypeOption => ({label: name, group: "Types", base: {kind: "named", name}})),
        {label: INLINE_ENUM_LABEL, group: "Other", base: {kind: "enum", members: NO_NAME}},
        {label: ENGINE_ENUM_LABEL, group: "Other", base: {kind: "named", name: NO_NAME}},
        {label: STRUCT_OPTION_LABEL, group: "Other", base: {kind: "struct"}},
    ];
}

export function optionIndexOf(options: readonly SchemaTypeOption[], base: SchemaBase): number {
    const exact = options.findIndex(option => JSON.stringify(option.base) === JSON.stringify(base));
    if (exact >= 0) return exact;
    if (base.kind === "enum") return options.findIndex(option => option.label === INLINE_ENUM_LABEL);
    if (base.kind === "named") return options.findIndex(option => option.label === ENGINE_ENUM_LABEL);
    return NOT_FOUND;
}
