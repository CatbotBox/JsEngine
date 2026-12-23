import {existsSync, readdirSync} from "fs";
import {join, resolve} from "path";
import {App} from "../../src/engine/core";
import type {DebugWorld, System, SystemCtor} from "../../src/engine/core";
import {PredictionCorrectionRestoreSystem} from "../../src/engine/network";
import {NO_SPLASH} from "../../src/engine/project/projectSplash";
import type {RenderBackendKind} from "../../src/engine/rendering/renderBackend";
import type {StartProject} from "../../src/engine/project/startGameTypes";
import {RenderingSystemGroup, TransformInterpolationRestoreSystem} from "../../src/engine/rendering";
import type {RenderPassCtor} from "../../src/engine/rendering/renderPasses";
import type {SchemaEntry} from "../../src/engine/scene";
import {MemoryPlatform} from "../../src/engine/testing/memoryPlatform";
import {installCellsBackend} from "../../src/backends/cells";
import {FrameKeeper} from "../../src/backends/cells/testing/frameKeeper";
import {CellRenderSystemGroup} from "../../src/backends/cells/cellRenderSystemGroup";
import {installPixelsBackend, MemoryPixelPresenter} from "../../src/backends/pixels";
import {PixelRenderSystemGroup} from "../../src/backends/pixels/pixelRenderSystemGroup";
import {nodePlatform} from "../../src/hosts/terminal";
import {projectModuleExport} from "../../src/toolchain/projectData/generatedModules";
import {
    DEFAULT_ENTRY_FILE,
    generatedBackendPassesExport,
    generatedBackendSchemasExport,
    generatedBackendSchemasFile,
    generatedBackendSystemsExport,
    generatedBackendSystemsFile,
    START_PROJECT_EXPORT,
} from "../../src/toolchain/projectLayout";
import {installFakeGpuBackend} from "../support/fakeGpuBackend";
import {expect, finishTest, recordConsole} from "../support/integrationReport";

const DEMOS = resolve(__dirname, "..", "..", "demo");
const CELLS = {columns: 120, rows: 40};
const PIXELS = {widthPx: 640, heightPx: 384};
const BACKENDS: readonly RenderBackendKind[] = ["cells", "pixels", "gpu"];
const RESTORES: readonly SystemCtor<System>[] = [PredictionCorrectionRestoreSystem, TransformInterpolationRestoreSystem];
const NOT_FOUND = -1;

recordConsole();

function installBackend(world: DebugWorld, backend: RenderBackendKind, passes: readonly RenderPassCtor[]): void {
    if (backend === "cells") installCellsBackend(world, new FrameKeeper(CELLS.columns, CELLS.rows), passes);
    else if (backend === "pixels") installPixelsBackend(world, new MemoryPixelPresenter(PIXELS), passes);
    else installFakeGpuBackend(world, PIXELS, passes);
}

async function startedWorld(folder: string, backend: RenderBackendKind): Promise<DebugWorld> {
    const systemsFile = generatedBackendSystemsFile(backend), host = nodePlatform();
    const world = new App({platform: new MemoryPlatform({fileSource: host.files, inflate: host.inflate})}).createDebugWorld();
    installBackend(world, backend, projectModuleExport(folder, systemsFile, generatedBackendPassesExport(backend)) as readonly RenderPassCtor[]);
    await (projectModuleExport(folder, DEFAULT_ENTRY_FILE, START_PROJECT_EXPORT) as StartProject)(world, {
        directory: folder,
        backendSystems: projectModuleExport(folder, systemsFile, generatedBackendSystemsExport(backend)) as readonly SystemCtor<System>[],
        hostSchemas: projectModuleExport(folder, generatedBackendSchemasFile(backend), generatedBackendSchemasExport(backend)) as readonly SchemaEntry[],
        splash: NO_SPLASH,
    });
    return world;
}

async function checkOrder(demo: string, backend: RenderBackendKind): Promise<void> {
    const world = await startedWorld(join(DEMOS, demo), backend);
    const order = world.tryGetSystem(RenderingSystemGroup)!.systems;
    const isRestore = (system: System): boolean => RESTORES.some(restore => system instanceof restore);
    const firstRestore = order.findIndex(isRestore), late = order.slice(firstRestore).filter(system => !isRestore(system)).map(system => system.constructor.name);
    const drawing = order.findIndex(system => system instanceof CellRenderSystemGroup || system instanceof PixelRenderSystemGroup);
    expect(drawing !== NOT_FOUND && firstRestore !== NOT_FOUND && late.length === 0, `${demo} ${backend}: the drawn transforms are put back after everything that draws${late.length > 0 ? `, but ${late.join(", ")} run later` : ""}`);
    world.stop();
}

async function main(): Promise<void> {
    const demos = readdirSync(DEMOS).filter(demo => existsSync(join(DEMOS, demo, DEFAULT_ENTRY_FILE)));
    for (const demo of demos) for (const backend of BACKENDS) await checkOrder(demo, backend);
    finishTest("restore order integration test");
}

void main();
