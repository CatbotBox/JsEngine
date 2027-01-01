import type {SchemaAssetType, SchemaType} from "../../engine/scene/dataAssetSchemaTypes";
import type {ResourceDeclarations} from "./resourceDeclarations";
import type {ResourceImports} from "./resourceImports";
import {ENGINE_ASSET_VALUE_SOURCES} from "./engineCatalog";

const NULLABLE_SUFFIX = " | undefined";
const UNDEFINED_VALUE = "undefined";
const IDENTITY_ROTATION = "Vec4.alloc(0, 0, 0, 1)";
const IDENTIFIER = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

const KIND_TYPES: Readonly<Record<string, string>> = {
    number: "number", integer: "Int", boolean: "boolean", string: "string", textLines: "TextLines",
    vec2: "Vec2", vec3: "Vec3", rotation: "Quat", rgb: "Color", textColor: "TextColor",
};

const KIND_DEFAULTS: Readonly<Record<string, string>> = {
    number: "0", integer: "0", boolean: "false", string: "\"\"", textLines: "[]",
    vec2: "Vec2.alloc()", vec3: "Vec3.alloc()", rotation: IDENTITY_ROTATION, rgb: "Color.BLACK", textColor: "TextColor.DEFAULT",
};

const KIND_DEFAULT_ENGINE_NAMES: Readonly<Record<string, string>> = {vec2: "Vec2", vec3: "Vec3", rotation: "Vec4", rgb: "Color", textColor: "TextColor"};

export function propertyKey(key: string): string {
    return IDENTIFIER.test(key) ? key : JSON.stringify(key);
}

export class ResourceTypes {
    public constructor(private readonly declarations: ResourceDeclarations, private readonly imports: ResourceImports) {
    }

    public typeText(type: SchemaType): string {
        const nullable = "nullable" in type && type.nullable ? NULLABLE_SUFFIX : "";
        switch (type.kind) {
            case "asset":
                return this.assetTypeText(type) + NULLABLE_SUFFIX;
            case "enum":
                return type.definedBy === "engine" ? this.imports.useEngineEnum(type.typeName!) : this.declarations.nameOf(type);
            case "struct":
                return this.declarations.nameOf(type) + nullable;
            case "list": {
                const isRequiredAsset = type.element.kind === "asset" && !type.element.nullable;
                const element = isRequiredAsset ? this.assetTypeText(type.element as SchemaAssetType) : this.typeText(type.element);
                const isUnion = type.element.kind !== "list" && element.endsWith(NULLABLE_SUFFIX);
                return isUnion ? `(${element})[]` : `${element}[]`;
            }
            default:
                return this.imports.use(KIND_TYPES[type.kind]) + nullable;
        }
    }

    private assetTypeText(type: SchemaAssetType): string {
        return this.imports.use(ENGINE_ASSET_VALUE_SOURCES.get(type.assetType)?.name ?? type.assetType);
    }

    public defaultValue(type: SchemaType): string {
        const isNullable = "nullable" in type && type.nullable;
        if (isNullable || type.kind === "asset") return UNDEFINED_VALUE;
        switch (type.kind) {
            case "enum":
                return type.definedBy === "engine" ? JSON.stringify(type.members[0].value) : `${this.declarations.nameOf(type)}.${type.members[0].name}`;
            case "struct":
                return `new ${this.declarations.nameOf(type)}()`;
            case "list":
                return "[]";
            default: {
                const engineName = KIND_DEFAULT_ENGINE_NAMES[type.kind];
                if (engineName !== undefined) this.imports.use(engineName);
                return KIND_DEFAULTS[type.kind];
            }
        }
    }
}
