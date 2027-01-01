import {existsSync} from "fs";
import {join} from "path";
import {registerBuiltinImageDecoders} from "../../engine/assets/image/builtinDecoders";
import type {AssetLoadOptions} from "../../engine/platform";
import type {ComponentSchemaRegistry, SchemaEntry} from "../../engine/scene";
import {createProjectSchemaRegistry} from "../../engine/project/projectSchemas";
import {EDITOR_SCHEMAS} from "../../editor/world/editorSchemas";
import type {ProjectAssetManifest} from "../../hosts/web/projectAssetManifest";
import {GENERATED_SCHEMAS_FILE} from "../projectLayout";
import {ON_DEMAND_PREFAB_BYTES, ProjectAssetRecorder} from "./projectAssetRecorder";
import {projectAssetSourcesOf} from "./projectAssetSources";

export {ON_DEMAND_PREFAB_BYTES};

const NO_SCHEMAS: readonly SchemaEntry[] = [];

interface GeneratedSchemasModule {
    readonly generatedSchemas?: readonly SchemaEntry[];
}

export function buildProjectAssetManifest(
    root: string,
    projectDirectory: string,
    base: AssetLoadOptions,
    registry: ComponentSchemaRegistry,
    onDemandPrefabBytes: number = ON_DEMAND_PREFAB_BYTES,
): ProjectAssetManifest {
    registerBuiltinImageDecoders();
    return new ProjectAssetRecorder(root, projectAssetSourcesOf(join(root, projectDirectory)), projectDirectory, base, registry, onDemandPrefabBytes).manifest();
}

export async function projectAssetRegistry(projectFolder: string): Promise<ComponentSchemaRegistry> {
    const schemasModule = join(projectFolder, GENERATED_SCHEMAS_FILE);
    const generated = existsSync(schemasModule)
        ? await import(schemasModule) as GeneratedSchemasModule
        : {};
    return createProjectSchemaRegistry({hostSchemas: EDITOR_SCHEMAS, schemas: generated.generatedSchemas ?? NO_SCHEMAS});
}
