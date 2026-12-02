import {SCHEMA_FIELD_KINDS} from "../../engine/scene/dataAssetSchemaTypes";
import type {SchemaFieldKind} from "../../engine/scene/dataAssetSchemaTypes";
import {isSceneJsonObject} from "../../engine/scene/sceneDocument";
import type {SceneJsonObject, SceneJsonValue} from "../../engine/scene";

export type SchemaBase =
    | {readonly kind: "field", readonly fieldKind: SchemaFieldKind}
    | {readonly kind: "asset", readonly assetType: string}
    | {readonly kind: "enum", readonly members: string}
    | {readonly kind: "named", readonly name: string}
    | {readonly kind: "struct"};

export interface SchemaTypeChoice {
    readonly base: SchemaBase;
    readonly nullable: boolean;
    readonly list: boolean;
}

export const NULLABLE_SUFFIX = "?";
export const LIST_SUFFIX = "[]";
export const STRUCT_LABEL = "struct";

const ASSET_SPELLING = /^asset<([^<>]*)>$/;
const ENUM_SPELLING = /^enum<([^<>]*)>$/;
const LIST_ELEMENT_COUNT = 1;
const FIELD_KINDS: ReadonlySet<string> = new Set(SCHEMA_FIELD_KINDS);
const NO_MEMBERS: SceneJsonObject = {};

export function baseOfText(text: string): SchemaBase {
    if (FIELD_KINDS.has(text)) return {kind: "field", fieldKind: text as SchemaFieldKind};
    const asset = ASSET_SPELLING.exec(text);
    if (asset !== null) return {kind: "asset", assetType: asset[1]};
    const enumSpelling = ENUM_SPELLING.exec(text);
    if (enumSpelling !== null) return {kind: "enum", members: enumSpelling[1]};
    return {kind: "named", name: text};
}

export function baseText(base: SchemaBase): string {
    switch (base.kind) {
        case "field":
            return base.fieldKind;
        case "asset":
            return `asset<${base.assetType}>`;
        case "enum":
            return `enum<${base.members}>`;
        case "named":
            return base.name;
        case "struct":
            return STRUCT_LABEL;
    }
}

export function isNullableText(text: string): boolean {
    return text.endsWith(NULLABLE_SUFFIX);
}

export function withoutNullable(text: string): string {
    return isNullableText(text) ? text.slice(0, -NULLABLE_SUFFIX.length) : text;
}

export function isListSpelling(spelling: SceneJsonValue): spelling is SceneJsonValue[] {
    return Array.isArray(spelling) && spelling.length === LIST_ELEMENT_COUNT;
}

export function choiceOfSpelling(spelling: SceneJsonValue): SchemaTypeChoice | undefined {
    if (isListSpelling(spelling)) {
        const element = choiceOfSpelling(spelling[0]);
        return element === undefined || element.list ? undefined : {...element, list: true};
    }
    if (isSceneJsonObject(spelling)) return {base: {kind: "struct"}, nullable: false, list: false};
    if (typeof spelling !== "string") return undefined;
    return {base: baseOfText(withoutNullable(spelling)), nullable: isNullableText(spelling), list: false};
}

export function spellingOfChoice(choice: SchemaTypeChoice, structMembers: SceneJsonObject = NO_MEMBERS): SceneJsonValue {
    const element = choice.base.kind === "struct" ? structMembers : baseText(choice.base) + (choice.nullable ? NULLABLE_SUFFIX : "");
    return choice.list ? [element] : element;
}

export function spellingLabel(spelling: SceneJsonValue): string {
    if (Array.isArray(spelling)) return spelling.map(spellingLabel).join(", ") + LIST_SUFFIX;
    if (isSceneJsonObject(spelling)) return STRUCT_LABEL;
    return String(spelling);
}
