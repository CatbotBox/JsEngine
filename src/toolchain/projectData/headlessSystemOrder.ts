import {installCellsBackend} from "../../backends/cells/cellsBackend";
import {installPixelsBackend} from "../../backends/pixels/pixelsBackend";
import {MemoryPixelPresenter} from "../../backends/pixels/memoryPixelPresenter";
import {App} from "../../engine/core";
import type {DebugWorld, System, SystemCtor} from "../../engine/core";
import {NO_SPLASH} from "../../engine/project/projectSplash";
import type {StartProject} from "../../engine/project/startGameTypes";
import type {RenderPassCtor} from "../../engine/rendering/renderPasses";
import type {SchemaEntry} from "../../engine/scene";
import {MemoryPlatform, MemoryTerminal} from "../../engine/testing/memoryPlatform";
import {AnsiCellPresenter, nodePlatform} from "../../hosts/terminal";
import {readProjectManifest} from "../project";
import {
    DEFAULT_ENTRY_FILE,
    generatedBackendPassesExport,
    generatedBackendSchemasExport,
    generatedBackendSchemasFile,
    generatedBackendSystemsExport,
    generatedBackendSystemsFile,
    START_PROJECT_EXPORT,
} from "../projectLayout";
import {prepareGeneratedFiles, projectModuleExport} from "./generatedModules";
import type {GeneratedFilesUse} from "./generatedModules";
import {systemOrderEntries} from "./systemOrder";
import type {SystemOrderEntry} from "./systemOrder";

export type HeadlessBackend = "cells" | "pixels";

export const HEADLESS_BACKENDS: readonly HeadlessBackend[] = ["cells", "pixels"];
export const DEFAULT_HEADLESS_BACKEND: HeadlessBackend = "cells";

const CELL_SIZE = {columns: 120, rows: 40};
const PIXEL_SIZE = {widthPx: 640, heightPx: 384};

interface BackendModules {
    readonly systems: readonly SystemCtor<System>[];
    readonly passes: readonly RenderPassCtor[];
    readonly schemas: readonly SchemaEntry[];
}

function backendModules(folder: string, backend: HeadlessBackend): BackendModules {
    const systemsFile = generatedBackendSystemsFile(backend);
    return {
        systems: projectModuleExport(folder, systemsFile, generatedBackendSystemsExport(backend)) as readonly SystemCtor<System>[],
        passes: projectModuleExport(folder, systemsFile, generatedBackendPassesExport(backend)) as readonly RenderPassCtor[],
        schemas: projectModuleExport(folder, generatedBackendSchemasFile(backend), generatedBackendSchemasExport(backend)) as readonly SchemaEntry[],
    };
}

function installHeadlessBackend(world: DebugWorld, backend: HeadlessBackend, passes: readonly RenderPassCtor[]): void {
    if (backend === "cells") installCellsBackend(world, new AnsiCellPresenter(new MemoryTerminal(CELL_SIZE)), passes);
    else installPixelsBackend(world, new MemoryPixelPresenter(PIXEL_SIZE), passes);
}

export async function startedSystemOrder(folder: string, backend: HeadlessBackend, use: GeneratedFilesUse): Promise<SystemOrderEntry[]> {
    prepareGeneratedFiles(folder, use);
    const entry = readProjectManifest(folder).entry ?? DEFAULT_ENTRY_FILE;
    const startProject = projectModuleExport(folder, entry, START_PROJECT_EXPORT) as StartProject;
    const modules = backendModules(folder, backend);
    const host = nodePlatform();
    const world = new App({platform: new MemoryPlatform({fileSource: host.files, inflate: host.inflate})}).createDebugWorld();
    try {
        installHeadlessBackend(world, backend, modules.passes);
        await startProject(world, {directory: folder, backendSystems: modules.systems, hostSchemas: modules.schemas, splash: NO_SPLASH});
        return systemOrderEntries(world.rootSystemGroup!);
    } finally {
        world.stop();
    }
}
