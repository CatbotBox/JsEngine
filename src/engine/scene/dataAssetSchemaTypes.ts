import type {EnumMember} from "./fieldSchema";

export const SCHEMA_FIELD_KINDS = ["number", "integer", "boolean", "string", "textLines", "vec2", "vec3", "rotation", "rgb", "textColor"] as const;

export type SchemaFieldKind = typeof SCHEMA_FIELD_KINDS[number];

export interface SchemaPlainType {
    readonly kind: SchemaFieldKind;
    readonly nullable: boolean;
}

export interface SchemaAssetType {
    readonly kind: "asset";
    readonly assetType: string;
    readonly nullable: boolean;
}

export interface SchemaEnumType {
    readonly kind: "enum";
    readonly members: readonly EnumMember[];
    readonly typeName?: string;
    readonly definedBy?: "engine";
}

export interface SchemaStructType {
    readonly kind: "struct";
    readonly fields: readonly SchemaField[];
    readonly nullable: boolean;
    readonly typeName?: string;
}

export interface SchemaListType {
    readonly kind: "list";
    readonly element: SchemaType;
}

export type SchemaType = SchemaPlainType | SchemaAssetType | SchemaEnumType | SchemaStructType | SchemaListType;

export type SchemaField = SchemaType & {readonly key: string};

export type SchemaNamedType = SchemaEnumType | SchemaStructType;

export interface DataAssetSchema {
    readonly type: string;
    readonly types: ReadonlyMap<string, SchemaNamedType>;
    readonly fields: readonly SchemaField[];
}

export interface DataAssetSchemaOptions {
    readonly assetTypes: ReadonlySet<string>;
    readonly engineEnumMembers?: (typeName: string) => readonly EnumMember[] | undefined;
    readonly path?: string;
}
