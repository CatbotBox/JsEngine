import type {SchemaType} from "../../engine/scene/dataAssetSchemaTypes";
import type {ConfigDeclarations} from "./configDeclarations";
import {ENGINE_ASSET_VALUE_SOURCES} from "./engineCatalog";
import type {ModuleImport} from "./generatedModule";
import type {ProjectSources} from "./projectSources";

type ImportMode = "type" | "value";

interface EngineName {
    readonly entryPoint: string;
    readonly mode: ImportMode;
}

const ENGINE_CORE = "engine/core";
const ENGINE_MATH = "engine/math";
const ENGINE_RENDERING = "engine/rendering";
const ENGINE_SCENE = "engine/scene";
const NULLABLE_SUFFIX = " | undefined";
const UNDEFINED_VALUE = "undefined";
const IDENTITY_ROTATION = "Vec4.alloc(0, 0, 0, 1)";
const IDENTIFIER = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

export const RESOURCE_CLASS = "Resource";

const ENGINE_NAMES: ReadonlyMap<string, EngineName> = new Map<string, EngineName>([
    [RESOURCE_CLASS, {entryPoint: ENGINE_CORE, mode: "value"}],
    ["Int", {entryPoint: ENGINE_SCENE, mode: "type"}],
    ["Rgb", {entryPoint: ENGINE_SCENE, mode: "type"}],
    ["TextLines", {entryPoint: ENGINE_SCENE, mode: "type"}],
    ["Quat", {entryPoint: ENGINE_SCENE, mode: "type"}],
    ["Vec2", {entryPoint: ENGINE_MATH, mode: "value"}],
    ["Vec3", {entryPoint: ENGINE_MATH, mode: "value"}],
    ["Vec4", {entryPoint: ENGINE_MATH, mode: "value"}],
    ["TextColor", {entryPoint: ENGINE_RENDERING, mode: "value"}],
    ...[...ENGINE_ASSET_VALUE_SOURCES.values()].map(source => [source.name, {entryPoint: source.entryPoint, mode: "type"}] as const),
]);

export const RESERVED_CONFIG_NAMES: readonly string[] = [...ENGINE_NAMES.keys(), "Object", "Number"];

const KIND_TYPES: Readonly<Record<string, string>> = {
    number: "number", integer: "Int", boolean: "boolean", string: "string", textLines: "TextLines",
    vec2: "Vec2", vec3: "Vec3", rotation: "Quat", rgb: "Rgb", textColor: "TextColor",
};

const KIND_DEFAULTS: Readonly<Record<string, string>> = {
    number: "0", integer: "0", boolean: "false", string: "\"\"", textLines: "[]",
    vec2: "Vec2.alloc()", vec3: "Vec3.alloc()", rotation: IDENTITY_ROTATION, rgb: "0", textColor: "TextColor.DEFAULT",
};

const KIND_DEFAULT_ENGINE_NAMES: Readonly<Record<string, string>> = {vec2: "Vec2", vec3: "Vec3", rotation: "Vec4", textColor: "TextColor"};

export function propertyKey(key: string): string {
    return IDENTIFIER.test(key) ? key : JSON.stringify(key);
}

export class ConfigTypes {
    private readonly used = new Set<string>();

    public constructor(private readonly declarations: ConfigDeclarations) {
    }

    public use(name: string): string {
        if (ENGINE_NAMES.has(name)) this.used.add(name);
        return name;
    }

    public moduleImports(sources: ProjectSources): ModuleImport[] {
        return [...this.used].map(name => {
            const {entryPoint, mode} = ENGINE_NAMES.get(name)!;
            return {names: [name], module: sources.entryPointModule(entryPoint), typeOnly: mode === "type"};
        });
    }

    public typeText(type: SchemaType): string {
        const nullable = "nullable" in type && type.nullable ? NULLABLE_SUFFIX : "";
        switch (type.kind) {
            case "asset":
                return this.use(ENGINE_ASSET_VALUE_SOURCES.get(type.assetType)?.name ?? type.assetType) + NULLABLE_SUFFIX;
            case "enum":
                return this.declarations.nameOf(type);
            case "struct":
                return this.declarations.nameOf(type) + nullable;
            case "list": {
                const element = this.typeText(type.element);
                const isUnion = type.element.kind !== "list" && element.endsWith(NULLABLE_SUFFIX);
                return isUnion ? `(${element})[]` : `${element}[]`;
            }
            default:
                return this.use(KIND_TYPES[type.kind]) + nullable;
        }
    }

    public defaultValue(type: SchemaType): string {
        const isNullable = "nullable" in type && type.nullable;
        if (isNullable || type.kind === "asset") return UNDEFINED_VALUE;
        switch (type.kind) {
            case "enum":
                return `${this.declarations.nameOf(type)}.${type.members[0].name}`;
            case "struct":
                return `new ${this.declarations.nameOf(type)}()`;
            case "list":
                return "[]";
            default: {
                const engineName = KIND_DEFAULT_ENGINE_NAMES[type.kind];
                if (engineName !== undefined) this.use(engineName);
                return KIND_DEFAULTS[type.kind];
            }
        }
    }
}
