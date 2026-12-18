import {ENGINE_SCHEMAS} from "../../engine/scene/engineComponentSchemas";
import type {SchemaEntry} from "../../engine/scene/schemaEntries";
import {ENGINE_SYSTEM_CLASSES, engineSchemaModuleExportOf, engineSystemGroupOf} from "../generate/engineCatalog";
import type {SourceExport} from "../generate/engineCatalog";
import {blueprintAssetPaths, scenePaths} from "./blueprintAssets";
import {blueprintFieldsOf} from "./blueprintCatalog";
import type {BlueprintCatalog, BlueprintCatalogFunction, BlueprintCatalogSystem, BlueprintCatalogType, BlueprintImport} from "./blueprintCatalog";
import {engineEntryPointModule} from "./blueprintEngineNames";

const NO_ASSET_PATHS: readonly string[] = [];
const NO_FUNCTIONS: ReadonlyMap<string, BlueprintCatalogFunction> = new Map<string, BlueprintCatalogFunction>();

export const ENGINE_TYPES_NEEDING_CONSTRUCTOR_ARGUMENTS: ReadonlySet<string> = new Set(["Parent"]);

let engineTypes: readonly BlueprintCatalogType[] | undefined;
let engineSystems: ReadonlyMap<string, BlueprintCatalogSystem> | undefined;

function importOf(source: SourceExport): BlueprintImport {
    return {module: engineEntryPointModule(source.entryPoint), name: source.name};
}

function engineTypesOf(entry: SchemaEntry): BlueprintCatalogType[] {
    if (entry.kind !== "componentSchema" && entry.kind !== "resourceSchema") return [];
    const schema = entry.build();
    const source = engineSchemaModuleExportOf(schema.ctor);
    if (source === undefined) return [];
    const type: BlueprintCatalogType = {
        name: schema.name,
        role: entry.kind === "componentSchema" ? "component" : "resource",
        source: importOf(source),
        fields: blueprintFieldsOf(schema.fields),
    };
    return [ENGINE_TYPES_NEEDING_CONSTRUCTOR_ARGUMENTS.has(source.name) ? {...type, needsConstructorArguments: true} : type];
}

export function engineBlueprintTypes(): readonly BlueprintCatalogType[] {
    engineTypes ??= ENGINE_SCHEMAS.flatMap(engineTypesOf);
    return engineTypes;
}

export function engineBlueprintSystems(): ReadonlyMap<string, BlueprintCatalogSystem> {
    engineSystems ??= new Map([...ENGINE_SYSTEM_CLASSES].map(([name, source]) => [name, {source: importOf(source), groupOrUnknown: engineSystemGroupOf(name)}]));
    return engineSystems;
}

export function engineBlueprintCatalog(inputActions: Iterable<string>, assetPaths: Iterable<string> = NO_ASSET_PATHS): BlueprintCatalog {
    return {
        types: new Map(engineBlueprintTypes().map(type => [type.name, type])),
        systems: engineBlueprintSystems(),
        inputActions: new Set(inputActions),
        assets: blueprintAssetPaths(assetPaths),
        scenes: scenePaths(assetPaths),
        functions: NO_FUNCTIONS,
    };
}
