import {ENGINE_ASSET_VALUE_SOURCES} from "./engineCatalog";
import {engineEnumAlias} from "./engineEnumAliases";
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

export const RESOURCE_CLASS = "Resource";

const ENGINE_NAMES: ReadonlyMap<string, EngineName> = new Map<string, EngineName>([
    [RESOURCE_CLASS, {entryPoint: ENGINE_CORE, mode: "value"}],
    ["Int", {entryPoint: ENGINE_SCENE, mode: "type"}],
    ["Color", {entryPoint: ENGINE_RENDERING, mode: "value"}],
    ["TextLines", {entryPoint: ENGINE_SCENE, mode: "type"}],
    ["Quat", {entryPoint: ENGINE_SCENE, mode: "type"}],
    ["Vec2", {entryPoint: ENGINE_MATH, mode: "value"}],
    ["Vec3", {entryPoint: ENGINE_MATH, mode: "value"}],
    ["Vec4", {entryPoint: ENGINE_MATH, mode: "value"}],
    ["TextColor", {entryPoint: ENGINE_RENDERING, mode: "value"}],
    ...[...ENGINE_ASSET_VALUE_SOURCES.values()].map(source => [source.name, {entryPoint: source.entryPoint, mode: "type"}] as const),
]);

export const RESERVED_RESOURCE_NAMES: readonly string[] = [...ENGINE_NAMES.keys(), "Object", "Number"];

export class ResourceImports {
    private readonly used = new Map<string, EngineName>();

    public constructor(private readonly sources: ProjectSources) {
    }

    public use(name: string): string {
        const engineName = ENGINE_NAMES.get(name);
        if (engineName !== undefined) this.used.set(name, engineName);
        return name;
    }

    public useEngineEnum(name: string): string {
        const alias = engineEnumAlias(this.sources, name);
        if (alias === undefined) throw new Error(`${name} is not an engine enum`);
        this.used.set(name, {entryPoint: alias.entryPoint, mode: "type"});
        return name;
    }

    public moduleImports(sources: ProjectSources): ModuleImport[] {
        return [...this.used].map(([name, {entryPoint, mode}]) => ({names: [name], module: sources.entryPointModule(entryPoint), typeOnly: mode === "type"}));
    }
}
