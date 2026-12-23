import type {System, SystemCtor} from "../../src/engine/core";
import type {StartProject} from "../../src/engine/project/startGameTypes";
import type {RenderPassCtor} from "../../src/engine/rendering/renderPasses";
import type {SchemaEntry} from "../../src/engine/scene";
import {startProject as swarmStartProject} from "../../demo/swarm/generated/game";
import {generatedCellsSchemas as swarmCellsSchemas} from "../../demo/swarm/generated/schemas.cells";
import {generatedCellsPasses as swarmCellsPasses, generatedCellsSystems as swarmCellsSystems} from "../../demo/swarm/generated/systems.cells";
import {generatedPixelsSchemas as swarmPixelsSchemas} from "../../demo/swarm/generated/schemas.pixels";
import {generatedPixelsPasses as swarmPixelsPasses, generatedPixelsSystems as swarmPixelsSystems} from "../../demo/swarm/generated/systems.pixels";
import {generatedGpuSchemas as swarmGpuSchemas} from "../../demo/swarm/generated/schemas.gpu";
import {generatedGpuPasses as swarmGpuPasses, generatedGpuSystems as swarmGpuSystems} from "../../demo/swarm/generated/systems.gpu";
import {startProject as tanksStartProject} from "../../demo/tanks/generated/game";
import {generatedCellsSchemas as tanksCellsSchemas} from "../../demo/tanks/generated/schemas.cells";
import {generatedCellsPasses as tanksCellsPasses, generatedCellsSystems as tanksCellsSystems} from "../../demo/tanks/generated/systems.cells";
import {generatedPixelsSchemas as tanksPixelsSchemas} from "../../demo/tanks/generated/schemas.pixels";
import {generatedPixelsPasses as tanksPixelsPasses, generatedPixelsSystems as tanksPixelsSystems} from "../../demo/tanks/generated/systems.pixels";
import {generatedGpuSchemas as tanksGpuSchemas} from "../../demo/tanks/generated/schemas.gpu";
import {generatedGpuPasses as tanksGpuPasses, generatedGpuSystems as tanksGpuSystems} from "../../demo/tanks/generated/systems.gpu";
import {startProject as marbleStartProject} from "../../demo/marble/generated/game";
import {generatedCellsSchemas as marbleCellsSchemas} from "../../demo/marble/generated/schemas.cells";
import {generatedCellsPasses as marbleCellsPasses, generatedCellsSystems as marbleCellsSystems} from "../../demo/marble/generated/systems.cells";
import {generatedPixelsSchemas as marblePixelsSchemas} from "../../demo/marble/generated/schemas.pixels";
import {generatedPixelsPasses as marblePixelsPasses, generatedPixelsSystems as marblePixelsSystems} from "../../demo/marble/generated/systems.pixels";
import {generatedGpuSchemas as marbleGpuSchemas} from "../../demo/marble/generated/schemas.gpu";
import {generatedGpuPasses as marbleGpuPasses, generatedGpuSystems as marbleGpuSystems} from "../../demo/marble/generated/systems.gpu";
import {startProject as shopkeeperStartProject} from "../../demo/shopkeeper/generated/game";
import {generatedCellsSchemas as shopkeeperCellsSchemas} from "../../demo/shopkeeper/generated/schemas.cells";
import {generatedCellsPasses as shopkeeperCellsPasses, generatedCellsSystems as shopkeeperCellsSystems} from "../../demo/shopkeeper/generated/systems.cells";
import {generatedPixelsSchemas as shopkeeperPixelsSchemas} from "../../demo/shopkeeper/generated/schemas.pixels";
import {generatedPixelsPasses as shopkeeperPixelsPasses, generatedPixelsSystems as shopkeeperPixelsSystems} from "../../demo/shopkeeper/generated/systems.pixels";
import {generatedGpuSchemas as shopkeeperGpuSchemas} from "../../demo/shopkeeper/generated/schemas.gpu";
import {generatedGpuPasses as shopkeeperGpuPasses, generatedGpuSystems as shopkeeperGpuSystems} from "../../demo/shopkeeper/generated/systems.gpu";
import {startProject as demo2dStartProject} from "../../demo/2d/generated/game";
import {generatedCellsSchemas as demo2dCellsSchemas} from "../../demo/2d/generated/schemas.cells";
import {generatedCellsPasses as demo2dCellsPasses, generatedCellsSystems as demo2dCellsSystems} from "../../demo/2d/generated/systems.cells";
import {generatedPixelsSchemas as demo2dPixelsSchemas} from "../../demo/2d/generated/schemas.pixels";
import {generatedPixelsPasses as demo2dPixelsPasses, generatedPixelsSystems as demo2dPixelsSystems} from "../../demo/2d/generated/systems.pixels";
import {generatedGpuSchemas as demo2dGpuSchemas} from "../../demo/2d/generated/schemas.gpu";
import {generatedGpuPasses as demo2dGpuPasses, generatedGpuSystems as demo2dGpuSystems} from "../../demo/2d/generated/systems.gpu";
import {startProject as demo3dStartProject} from "../../demo/3d/generated/game";
import {generatedCellsSchemas as demo3dCellsSchemas} from "../../demo/3d/generated/schemas.cells";
import {generatedCellsPasses as demo3dCellsPasses, generatedCellsSystems as demo3dCellsSystems} from "../../demo/3d/generated/systems.cells";
import {generatedPixelsSchemas as demo3dPixelsSchemas} from "../../demo/3d/generated/schemas.pixels";
import {generatedPixelsPasses as demo3dPixelsPasses, generatedPixelsSystems as demo3dPixelsSystems} from "../../demo/3d/generated/systems.pixels";
import {generatedGpuSchemas as demo3dGpuSchemas} from "../../demo/3d/generated/schemas.gpu";
import {generatedGpuPasses as demo3dGpuPasses, generatedGpuSystems as demo3dGpuSystems} from "../../demo/3d/generated/systems.gpu";
import {startProject as widgetsStartProject} from "../../demo/widgets/generated/game";
import {generatedCellsSchemas as widgetsCellsSchemas} from "../../demo/widgets/generated/schemas.cells";
import {generatedCellsPasses as widgetsCellsPasses, generatedCellsSystems as widgetsCellsSystems} from "../../demo/widgets/generated/systems.cells";
import {generatedPixelsSchemas as widgetsPixelsSchemas} from "../../demo/widgets/generated/schemas.pixels";
import {generatedPixelsPasses as widgetsPixelsPasses, generatedPixelsSystems as widgetsPixelsSystems} from "../../demo/widgets/generated/systems.pixels";
import {generatedGpuSchemas as widgetsGpuSchemas} from "../../demo/widgets/generated/schemas.gpu";
import {generatedGpuPasses as widgetsGpuPasses, generatedGpuSystems as widgetsGpuSystems} from "../../demo/widgets/generated/systems.gpu";
import type {BenchBackend} from "./benchOutput";

export interface BenchDemoBackend {
    readonly passes: readonly RenderPassCtor[];
    readonly systems: readonly SystemCtor<System>[];
    readonly schemas: readonly SchemaEntry[];
}

export interface BenchDemo {
    readonly startProject: StartProject;
    readonly backends: Readonly<Record<BenchBackend, BenchDemoBackend>>;
}

export const BENCH_DEMOS = {
    swarm: {
        startProject: swarmStartProject,
        backends: {
            cells: {passes: swarmCellsPasses, systems: swarmCellsSystems, schemas: swarmCellsSchemas},
            pixels: {passes: swarmPixelsPasses, systems: swarmPixelsSystems, schemas: swarmPixelsSchemas},
            gpu: {passes: swarmGpuPasses, systems: swarmGpuSystems, schemas: swarmGpuSchemas},
        },
    },
    tanks: {
        startProject: tanksStartProject,
        backends: {
            cells: {passes: tanksCellsPasses, systems: tanksCellsSystems, schemas: tanksCellsSchemas},
            pixels: {passes: tanksPixelsPasses, systems: tanksPixelsSystems, schemas: tanksPixelsSchemas},
            gpu: {passes: tanksGpuPasses, systems: tanksGpuSystems, schemas: tanksGpuSchemas},
        },
    },
    marble: {
        startProject: marbleStartProject,
        backends: {
            cells: {passes: marbleCellsPasses, systems: marbleCellsSystems, schemas: marbleCellsSchemas},
            pixels: {passes: marblePixelsPasses, systems: marblePixelsSystems, schemas: marblePixelsSchemas},
            gpu: {passes: marbleGpuPasses, systems: marbleGpuSystems, schemas: marbleGpuSchemas},
        },
    },
    shopkeeper: {
        startProject: shopkeeperStartProject,
        backends: {
            cells: {passes: shopkeeperCellsPasses, systems: shopkeeperCellsSystems, schemas: shopkeeperCellsSchemas},
            pixels: {passes: shopkeeperPixelsPasses, systems: shopkeeperPixelsSystems, schemas: shopkeeperPixelsSchemas},
            gpu: {passes: shopkeeperGpuPasses, systems: shopkeeperGpuSystems, schemas: shopkeeperGpuSchemas},
        },
    },
    "2d": {
        startProject: demo2dStartProject,
        backends: {
            cells: {passes: demo2dCellsPasses, systems: demo2dCellsSystems, schemas: demo2dCellsSchemas},
            pixels: {passes: demo2dPixelsPasses, systems: demo2dPixelsSystems, schemas: demo2dPixelsSchemas},
            gpu: {passes: demo2dGpuPasses, systems: demo2dGpuSystems, schemas: demo2dGpuSchemas},
        },
    },
    "3d": {
        startProject: demo3dStartProject,
        backends: {
            cells: {passes: demo3dCellsPasses, systems: demo3dCellsSystems, schemas: demo3dCellsSchemas},
            pixels: {passes: demo3dPixelsPasses, systems: demo3dPixelsSystems, schemas: demo3dPixelsSchemas},
            gpu: {passes: demo3dGpuPasses, systems: demo3dGpuSystems, schemas: demo3dGpuSchemas},
        },
    },
    widgets: {
        startProject: widgetsStartProject,
        backends: {
            cells: {passes: widgetsCellsPasses, systems: widgetsCellsSystems, schemas: widgetsCellsSchemas},
            pixels: {passes: widgetsPixelsPasses, systems: widgetsPixelsSystems, schemas: widgetsPixelsSchemas},
            gpu: {passes: widgetsGpuPasses, systems: widgetsGpuSystems, schemas: widgetsGpuSchemas},
        },
    },
} satisfies Readonly<Record<string, BenchDemo>>;

export type BenchDemoName = keyof typeof BENCH_DEMOS;
