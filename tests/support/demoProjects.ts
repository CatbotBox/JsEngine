import type {System, SystemCtor, World} from "../../src/engine/core";
import type {ProjectHost, StartedGame, StartProject} from "../../src/engine/project/startGameTypes";
import type {RenderPassCtor} from "../../src/engine/rendering/renderPasses";
import type {SchemaEntry} from "../../src/engine/scene/schemaEntries";
import {installCellsBackend} from "../../src/backends/cells/cellsBackend";
import type {CellPresenter} from "../../src/backends/cells/cellPresenter";
import {installPixelsBackend} from "../../src/backends/pixels/pixelsBackend";
import type {PixelPresenter} from "../../src/backends/pixels/pixelPresenter";
import {startProject as startDemo2dProject} from "../../demo/2d/generated/game";
import {generatedSystems as demo2dSharedSystems} from "../../demo/2d/generated/systems";
import {generatedCellsSchemas as demo2dCellsSchemas} from "../../demo/2d/generated/schemas.cells";
import {generatedPixelsSchemas as demo2dPixelsSchemas} from "../../demo/2d/generated/schemas.pixels";
import {generatedCellsPasses as demo2dCellsPasses, generatedCellsSystems as demo2dCellsSystems} from "../../demo/2d/generated/systems.cells";
import {generatedPixelsPasses as demo2dPixelsPasses, generatedPixelsSystems as demo2dPixelsSystems} from "../../demo/2d/generated/systems.pixels";
import {startProject as startDemo3dProject} from "../../demo/3d/generated/game";
import {generatedSystems as demo3dSharedSystems} from "../../demo/3d/generated/systems";
import {generatedCellsSchemas as demo3dCellsSchemas} from "../../demo/3d/generated/schemas.cells";
import {generatedPixelsSchemas as demo3dPixelsSchemas} from "../../demo/3d/generated/schemas.pixels";
import {generatedCellsPasses as demo3dCellsPasses, generatedCellsSystems as demo3dCellsSystems} from "../../demo/3d/generated/systems.cells";
import {generatedPixelsPasses as demo3dPixelsPasses, generatedPixelsSystems as demo3dPixelsSystems} from "../../demo/3d/generated/systems.pixels";
import {startProject as startSwarmProject} from "../../demo/swarm/generated/game";
import {generatedSystems as swarmSharedSystems} from "../../demo/swarm/generated/systems";
import {generatedCellsSchemas as swarmCellsSchemas} from "../../demo/swarm/generated/schemas.cells";
import {generatedPixelsSchemas as swarmPixelsSchemas} from "../../demo/swarm/generated/schemas.pixels";
import {generatedCellsPasses as swarmCellsPasses, generatedCellsSystems as swarmCellsSystems} from "../../demo/swarm/generated/systems.cells";
import {generatedPixelsPasses as swarmPixelsPasses, generatedPixelsSystems as swarmPixelsSystems} from "../../demo/swarm/generated/systems.pixels";
import {startProject as startMarbleProject} from "../../demo/marble/generated/game";
import {generatedSystems as marbleSharedSystems} from "../../demo/marble/generated/systems";
import {generatedCellsSchemas as marbleCellsSchemas} from "../../demo/marble/generated/schemas.cells";
import {generatedPixelsSchemas as marblePixelsSchemas} from "../../demo/marble/generated/schemas.pixels";
import {generatedCellsPasses as marbleCellsPasses, generatedCellsSystems as marbleCellsSystems} from "../../demo/marble/generated/systems.cells";
import {generatedPixelsPasses as marblePixelsPasses, generatedPixelsSystems as marblePixelsSystems} from "../../demo/marble/generated/systems.pixels";
import {startProject as startWidgetsProject} from "../../demo/widgets/generated/game";
import {generatedSystems as widgetsSharedSystems} from "../../demo/widgets/generated/systems";
import {generatedCellsSchemas as widgetsCellsSchemas} from "../../demo/widgets/generated/schemas.cells";
import {generatedPixelsSchemas as widgetsPixelsSchemas} from "../../demo/widgets/generated/schemas.pixels";
import {generatedCellsPasses as widgetsCellsPasses, generatedCellsSystems as widgetsCellsSystems} from "../../demo/widgets/generated/systems.cells";
import {generatedPixelsPasses as widgetsPixelsPasses, generatedPixelsSystems as widgetsPixelsSystems} from "../../demo/widgets/generated/systems.pixels";
import {startProject as startShopkeeperProject} from "../../demo/shopkeeper/generated/game";
import {generatedSystems as shopkeeperSharedSystems} from "../../demo/shopkeeper/generated/systems";
import {generatedCellsSchemas as shopkeeperCellsSchemas} from "../../demo/shopkeeper/generated/schemas.cells";
import {generatedPixelsSchemas as shopkeeperPixelsSchemas} from "../../demo/shopkeeper/generated/schemas.pixels";
import {generatedCellsPasses as shopkeeperCellsPasses, generatedCellsSystems as shopkeeperCellsSystems} from "../../demo/shopkeeper/generated/systems.cells";
import {generatedPixelsPasses as shopkeeperPixelsPasses, generatedPixelsSystems as shopkeeperPixelsSystems} from "../../demo/shopkeeper/generated/systems.pixels";
import {startProject as startTanksProject} from "../../demo/tanks/generated/game";
import {generatedSystems as tanksSharedSystems} from "../../demo/tanks/generated/systems";
import {generatedCellsSchemas as tanksCellsSchemas} from "../../demo/tanks/generated/schemas.cells";
import {generatedPixelsSchemas as tanksPixelsSchemas} from "../../demo/tanks/generated/schemas.pixels";
import {generatedCellsPasses as tanksCellsPasses, generatedCellsSystems as tanksCellsSystems} from "../../demo/tanks/generated/systems.cells";
import {generatedPixelsPasses as tanksPixelsPasses, generatedPixelsSystems as tanksPixelsSystems} from "../../demo/tanks/generated/systems.pixels";
import {startProject as startUnderworksProject} from "../../demo/underworks/generated/game";
import {generatedSystems as underworksSharedSystems} from "../../demo/underworks/generated/systems";
import {generatedCellsSchemas as underworksCellsSchemas} from "../../demo/underworks/generated/schemas.cells";
import {generatedPixelsSchemas as underworksPixelsSchemas} from "../../demo/underworks/generated/schemas.pixels";
import {generatedCellsPasses as underworksCellsPasses, generatedCellsSystems as underworksCellsSystems} from "../../demo/underworks/generated/systems.cells";
import {generatedPixelsPasses as underworksPixelsPasses, generatedPixelsSystems as underworksPixelsSystems} from "../../demo/underworks/generated/systems.pixels";

export interface DemoBackendHost {
    readonly passes: readonly RenderPassCtor[];
    readonly systems: readonly SystemCtor<System>[];
    readonly schemas: readonly SchemaEntry[];
}

export interface DemoProject {
    readonly directory: string;
    readonly startProject: StartProject;
    readonly sharedSystems: readonly SystemCtor<System>[];
    readonly cells: DemoBackendHost;
    readonly pixels: DemoBackendHost;
}

export type DemoHost = Omit<ProjectHost, "backendSystems">;

export const DEMO_2D_PROJECT: DemoProject = {
    directory: "demo/2d",
    startProject: startDemo2dProject,
    sharedSystems: demo2dSharedSystems,
    cells: {passes: demo2dCellsPasses, systems: demo2dCellsSystems, schemas: demo2dCellsSchemas},
    pixels: {passes: demo2dPixelsPasses, systems: demo2dPixelsSystems, schemas: demo2dPixelsSchemas},
};

export const DEMO_3D_PROJECT: DemoProject = {
    directory: "demo/3d",
    startProject: startDemo3dProject,
    sharedSystems: demo3dSharedSystems,
    cells: {passes: demo3dCellsPasses, systems: demo3dCellsSystems, schemas: demo3dCellsSchemas},
    pixels: {passes: demo3dPixelsPasses, systems: demo3dPixelsSystems, schemas: demo3dPixelsSchemas},
};

export const SWARM_PROJECT: DemoProject = {
    directory: "demo/swarm",
    startProject: startSwarmProject,
    sharedSystems: swarmSharedSystems,
    cells: {passes: swarmCellsPasses, systems: swarmCellsSystems, schemas: swarmCellsSchemas},
    pixels: {passes: swarmPixelsPasses, systems: swarmPixelsSystems, schemas: swarmPixelsSchemas},
};

export const MARBLE_PROJECT: DemoProject = {
    directory: "demo/marble",
    startProject: startMarbleProject,
    sharedSystems: marbleSharedSystems,
    cells: {passes: marbleCellsPasses, systems: marbleCellsSystems, schemas: marbleCellsSchemas},
    pixels: {passes: marblePixelsPasses, systems: marblePixelsSystems, schemas: marblePixelsSchemas},
};

export const WIDGETS_PROJECT: DemoProject = {
    directory: "demo/widgets",
    startProject: startWidgetsProject,
    sharedSystems: widgetsSharedSystems,
    cells: {passes: widgetsCellsPasses, systems: widgetsCellsSystems, schemas: widgetsCellsSchemas},
    pixels: {passes: widgetsPixelsPasses, systems: widgetsPixelsSystems, schemas: widgetsPixelsSchemas},
};

export const SHOPKEEPER_PROJECT: DemoProject = {
    directory: "demo/shopkeeper",
    startProject: startShopkeeperProject,
    sharedSystems: shopkeeperSharedSystems,
    cells: {passes: shopkeeperCellsPasses, systems: shopkeeperCellsSystems, schemas: shopkeeperCellsSchemas},
    pixels: {passes: shopkeeperPixelsPasses, systems: shopkeeperPixelsSystems, schemas: shopkeeperPixelsSchemas},
};

export const TANKS_PROJECT: DemoProject = {
    directory: "demo/tanks",
    startProject: startTanksProject,
    sharedSystems: tanksSharedSystems,
    cells: {passes: tanksCellsPasses, systems: tanksCellsSystems, schemas: tanksCellsSchemas},
    pixels: {passes: tanksPixelsPasses, systems: tanksPixelsSystems, schemas: tanksPixelsSchemas},
};

export const UNDERWORKS_PROJECT: DemoProject = {
    directory: "demo/underworks",
    startProject: startUnderworksProject,
    sharedSystems: underworksSharedSystems,
    cells: {passes: underworksCellsPasses, systems: underworksCellsSystems, schemas: underworksCellsSchemas},
    pixels: {passes: underworksPixelsPasses, systems: underworksPixelsSystems, schemas: underworksPixelsSchemas},
};

function startDemo(world: World, project: DemoProject, backend: DemoBackendHost, host: DemoHost): Promise<StartedGame> {
    return project.startProject(world, {directory: project.directory, hostSchemas: backend.schemas, ...host, backendSystems: backend.systems});
}

export function startCellsDemo(world: World, presenter: CellPresenter, project: DemoProject, host: DemoHost = {}): Promise<StartedGame> {
    installCellsBackend(world, presenter, project.cells.passes);
    return startDemo(world, project, project.cells, host);
}

export function startPixelsDemo(world: World, presenter: PixelPresenter, project: DemoProject, host: DemoHost = {}): Promise<StartedGame> {
    installPixelsBackend(world, presenter, project.pixels.passes);
    return startDemo(world, project, project.pixels, host);
}
