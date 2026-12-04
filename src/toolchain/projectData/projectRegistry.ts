import {EDITOR_SCHEMAS} from "../../editor/world/editorSchemas";
import {createProjectSchemaRegistry} from "../../engine/project/projectSchemas";
import {RENDER_BACKEND_KINDS} from "../../engine/rendering/renderBackend";
import type {ComponentSchemaRegistry, SchemaEntry} from "../../engine/scene";
import {generatedBackendSchemasExport, generatedBackendSchemasFile, GENERATED_SCHEMAS_EXPORT, GENERATED_SCHEMAS_FILE} from "../projectLayout";
import {prepareGeneratedFiles, projectModuleExport} from "./generatedModules";
import type {GeneratedFilesUse} from "./generatedModules";

function schemaEntries(folder: string, file: string, exportName: string): readonly SchemaEntry[] {
    return projectModuleExport(folder, file, exportName) as readonly SchemaEntry[];
}

function isOwnBackendEntry(entry: SchemaEntry): boolean {
    return entry.kind !== "otherBackendTypes";
}

function everyBackendSchemaEntry(folder: string): SchemaEntry[] {
    return RENDER_BACKEND_KINDS.flatMap(kind => schemaEntries(folder, generatedBackendSchemasFile(kind), generatedBackendSchemasExport(kind))).filter(isOwnBackendEntry);
}

export function projectSchemaRegistry(folder: string, use: GeneratedFilesUse): ComponentSchemaRegistry {
    prepareGeneratedFiles(folder, use);
    return createProjectSchemaRegistry({
        hostSchemas: everyBackendSchemaEntry(folder),
        schemas: schemaEntries(folder, GENERATED_SCHEMAS_FILE, GENERATED_SCHEMAS_EXPORT),
    });
}

export function editorSchemaRegistry(folder: string, use: GeneratedFilesUse): ComponentSchemaRegistry {
    prepareGeneratedFiles(folder, use);
    return createProjectSchemaRegistry({
        hostSchemas: EDITOR_SCHEMAS,
        schemas: schemaEntries(folder, GENERATED_SCHEMAS_FILE, GENERATED_SCHEMAS_EXPORT),
    });
}
