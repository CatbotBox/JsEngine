import {existsSync} from "fs";
import {join} from "path";
import {registerBuiltinImageDecoders} from "../../engine/assets/image/builtinDecoders";
import type {AssetLoadOptions} from "../../engine/platform";
import type {ComponentSchemaRegistry, SchemaEntry} from "../../engine/scene";
import {createProjectSchemaRegistry} from "../../engine/project/projectSchemas";
import {EDITOR_SCHEMAS} from "../../editor/world/editorSchemas";
import type {ProjectAssetManifest} from "../../hosts/web/projectAssetManifest";
import {DISK_FILE_SYSTEM} from "../files/diskFileSystem";
import type {ToolchainFileSystem} from "../files/toolchainFileSystem";
import {documentPathsUnder, isProjectDocument} from "../projectDocuments";
import {GENERATED_SCHEMAS_FILE} from "../projectLayout";
import {hasProjectManifest, readProjectManifest} from "../project";
import {isFontFile, ON_DEMAND_PREFAB_BYTES, ProjectAssetRecorder} from "./projectAssetRecorder";
import type {ProjectAssetSources} from "./projectAssetRecorder";

export {ON_DEMAND_PREFAB_BYTES};

const NO_SCHEMAS: readonly SchemaEntry[] = [];

interface GeneratedSchemasModule {
    readonly generatedSchemas?: readonly SchemaEntry[];
}

export function projectAssetSourcesOf(folder: string, fileSystem: ToolchainFileSystem = DISK_FILE_SYSTEM): ProjectAssetSources {
    return {
        documents: documentPathsUnder(folder, isProjectDocument, fileSystem),
        fontFiles: documentPathsUnder(folder, isFontFile, fileSystem),
        splashImageOrNone: hasProjectManifest(folder, fileSystem) ? readProjectManifest(folder, fileSystem).splash?.image : undefined,
    };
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
