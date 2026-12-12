import type {BlueprintValueType} from "../../engine/blueprints/blueprintValues";

export type BlueprintTypeRole = "component" | "resource";

export interface BlueprintImport {
    readonly module: string;
    readonly name: string;
}

export interface BlueprintCatalogField {
    readonly key: string;
    readonly kind: string;
    readonly type: BlueprintValueType | undefined;
}

export interface BlueprintCatalogType {
    readonly name: string;
    readonly role: BlueprintTypeRole;
    readonly source: BlueprintImport;
    readonly fields: ReadonlyMap<string, BlueprintCatalogField> | undefined;
    readonly blueprintPath?: string;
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
}

export interface SchemaFieldShape {
    readonly key: string;
    readonly kind: string;
    readonly nullable?: boolean;
}

const NULLABLE_KIND_PREFIX = "nullable ";

function valueTypeOf(field: SchemaFieldShape): BlueprintValueType | undefined {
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
    return new Map(fields.map(field => [field.key, {
        key: field.key,
        kind: field.nullable === true ? `${NULLABLE_KIND_PREFIX}${field.kind}` : field.kind,
        type: valueTypeOf(field),
    }]));
}
