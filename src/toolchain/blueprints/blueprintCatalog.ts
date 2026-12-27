import type {BlueprintVariable} from "../../engine/blueprints/blueprintDocument";
import {isAssetPath, isBlueprintAssetType} from "../../engine/blueprints/blueprintValues";
import type {BlueprintAssetType, BlueprintValueType} from "../../engine/blueprints/blueprintValues";
import type {CustomEvent} from "./blueprintCustomEvents";
import type {PrefabRootComponents} from "./blueprintPrefabRoots";

export type BlueprintTypeRole = "component" | "resource";

export interface BlueprintImport {
    readonly module: string;
    readonly name: string;
}

export interface BlueprintCatalogField {
    readonly key: string;
    readonly kind: string;
    readonly type: BlueprintValueType | undefined;
    readonly defaultPath?: string;
}

export interface BlueprintCatalogType {
    readonly name: string;
    readonly role: BlueprintTypeRole;
    readonly source: BlueprintImport;
    readonly fields: ReadonlyMap<string, BlueprintCatalogField> | undefined;
    readonly needsConstructorArguments?: boolean;
    readonly blueprintPath?: string;
    readonly events?: ReadonlyMap<string, CustomEvent>;
}

export interface BlueprintCatalogParameter {
    readonly name: string;
    readonly type: BlueprintValueType;
    readonly optional: boolean;
    readonly takesColor?: boolean;
}

export interface BlueprintCatalogFunction {
    readonly key: string;
    readonly file: string;
    readonly name: string;
    readonly source: BlueprintImport;
    readonly takesWorld: boolean;
    readonly parameters: readonly BlueprintCatalogParameter[];
    readonly result: BlueprintValueType | undefined;
}

export interface BlueprintCatalogSystem {
    readonly source: BlueprintImport;
    readonly groupOrUnknown: string | undefined;
    readonly blueprintPath?: string;
}

export interface BlueprintCatalog {
    readonly types: ReadonlyMap<string, BlueprintCatalogType>;
    readonly systems: ReadonlyMap<string, BlueprintCatalogSystem>;
    readonly inputActions: ReadonlySet<string>;
    readonly assets: ReadonlyMap<BlueprintAssetType, ReadonlySet<string>>;
    readonly scenes: ReadonlySet<string>;
    readonly functions: ReadonlyMap<string, BlueprintCatalogFunction>;
    readonly prefabRootComponents?: PrefabRootComponents;
}

export interface SchemaFieldShape {
    readonly key: string;
    readonly kind: string;
    readonly nullable?: boolean;
    readonly assetType?: string;
    readonly defaultPath?: string;
}

const NULLABLE_KIND_PREFIX = "nullable ";
const ASSET_KIND = "asset";
const ENTITY_KIND = "entity";

function kindOf(field: SchemaFieldShape): string {
    if (field.kind === ASSET_KIND && field.assetType !== undefined) return `${field.assetType} ${ASSET_KIND}`;
    return field.nullable === true ? `${NULLABLE_KIND_PREFIX}${field.kind}` : field.kind;
}

function valueTypeOf(field: SchemaFieldShape): BlueprintValueType | undefined {
    if (field.kind === ENTITY_KIND) return ENTITY_KIND;
    if (field.kind === ASSET_KIND) return field.assetType !== undefined && isBlueprintAssetType(field.assetType) ? field.assetType : undefined;
    if (field.nullable === true) return undefined;
    switch (field.kind) {
        case "number":
        case "integer":
        case "boolean":
        case "string":
        case "vec2":
        case "vec3":
            return field.kind;
        default:
            return undefined;
    }
}

export function blueprintFieldsOf(fields: readonly SchemaFieldShape[]): ReadonlyMap<string, BlueprintCatalogField> {
    return new Map(fields.map(field => {
        const shape = {key: field.key, kind: kindOf(field), type: valueTypeOf(field)};
        return [field.key, field.defaultPath === undefined ? shape : {...shape, defaultPath: field.defaultPath}];
    }));
}

export function variableFieldOf(variable: BlueprintVariable): BlueprintCatalogField {
    const shape = {key: variable.name, kind: variable.type, type: variable.type};
    return isBlueprintAssetType(variable.type) && isAssetPath(variable.default) ? {...shape, defaultPath: variable.default} : shape;
}
