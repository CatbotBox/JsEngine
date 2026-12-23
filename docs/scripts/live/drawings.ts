import type {World} from "@jsengine/engine/core";
import {HostedProjects, HostedWorldDrawers, HostedWorldRendering} from "@jsengine/engine/hostedWorlds";
import type {HostedProjectTable, HostedWorldBackends, HostedWorldViewSize} from "@jsengine/engine/hostedWorlds";
import {LaunchParameters} from "@jsengine/engine/project";
import {DevicePixelRatio} from "@jsengine/engine/rendering";
import type {RenderBackendKind} from "@jsengine/engine/rendering";
import type {ExampleDrawing} from "../text/exampleMarker";
import {LetterShape} from "./letterShape";

export interface SceneDrawing {
    readonly name: ExampleDrawing;
    readonly backends: HostedWorldBackends;
    readonly drawnBy: RenderBackendKind | undefined;
    readonly letterShape: LetterShape | undefined;
    readonly leastCells: HostedWorldViewSize | undefined;
    readonly pixelSize: number | undefined;
}

type OtherKind = "cells" | "pixels";

const KIND_OF_DRAWING: Readonly<Record<ExampleDrawing, RenderBackendKind>> = {text: "cells", pixels: "pixels", "3D": "gpu"};
const OWN_DRAWING: ExampleDrawing = "3D";
const LEAST_DRAWINGS_SIDE_BY_SIDE = 2;
const SHRUNK_CELLS: HostedWorldViewSize = {width: 80, height: 24};
const SMALL_CELLS: HostedWorldViewSize = {width: 80, height: 1};
const LARGE_PIXEL_CSS_PX = 4;
const ONE_PIXEL_PER_CSS_PIXEL = 1;

const TABLES: Readonly<Record<OtherKind, () => Promise<HostedProjectTable>>> = {
    cells: async () => (await import("../../generated/projects.cells")).generatedCellsHostedProjects,
    pixels: async () => (await import("../../generated/projects.pixels")).generatedPixelsHostedProjects,
};

const EXAMPLES_PARAMETER = "examples";
const BOXED = "boxed";
const ON_PAGE = "page";

export function showsPageScenes({resources}: World): boolean {
    const asked = resources.tryGet(LaunchParameters)?.get(EXAMPLES_PARAMETER);
    return asked === ON_PAGE || asked !== BOXED && resources.tryGet(HostedWorldRendering)?.kind === "gpu";
}

function isOtherKind(kind: RenderBackendKind): kind is OtherKind {
    return kind === "cells" || kind === "pixels";
}

export function provideDrawers(world: World): void {
    const {resources} = world;
    if (resources.tryGet(HostedWorldRendering)?.kind !== "gpu" || resources.tryGet(HostedWorldDrawers) !== undefined) return;
    resources.insert(new HostedWorldDrawers("gpu", {
        cells: async () => (await import("@jsengine/backends/cells/hosted")).drawHostedCells,
        pixels: async () => (await import("@jsengine/backends/pixels/hosted")).drawHostedPixels,
    }));
}

function backendsFor(world: World, kind: RenderBackendKind, project: string, startScene: string | undefined): HostedWorldBackends {
    const projects = world.resources.get(HostedProjects), start = startScene === undefined ? {} : {startScene};
    if (!isOtherKind(kind) || kind === world.resources.tryGet(HostedWorldRendering)?.kind) return projects.backendsOf(project, start);
    return {[kind]: async () => projects.backendsOf(project, {...start, tables: [await TABLES[kind]()]})[kind]!()};
}

export function drawingsSideBySide(world: World, wanted: readonly ExampleDrawing[]): readonly ExampleDrawing[] {
    const {resources} = world, ownKind = resources.tryGet(HostedWorldRendering)?.kind, loaders = resources.tryGet(HostedWorldDrawers)?.loaders ?? {};
    const possible = wanted.filter(drawing => KIND_OF_DRAWING[drawing] === ownKind || loaders[KIND_OF_DRAWING[drawing]] !== undefined);
    return possible.length < LEAST_DRAWINGS_SIDE_BY_SIDE ? [] : possible;
}

export function sceneDrawingsOf(world: World, project: string, startScene: string | undefined, names: readonly ExampleDrawing[]): readonly SceneDrawing[] {
    const ownKind = world.resources.tryGet(HostedWorldRendering)?.kind, ratio = world.resources.tryGet(DevicePixelRatio)?.ratio ?? ONE_PIXEL_PER_CSS_PIXEL;
    if (names.length === 0) {
        const backends = world.resources.get(HostedProjects).backendsOf(project, startScene === undefined ? {} : {startScene});
        return [{name: OWN_DRAWING, backends, drawnBy: undefined, letterShape: undefined, leastCells: SHRUNK_CELLS, pixelSize: undefined}];
    }
    return names.map(name => {
        const kind = KIND_OF_DRAWING[name], isOwn = kind === ownKind;
        return {
            name,
            backends: backendsFor(world, kind, project, startScene),
            drawnBy: isOwn ? undefined : kind,
            letterShape: kind === "cells" && !isOwn ? new LetterShape() : undefined,
            leastCells: kind === "cells" ? SMALL_CELLS : undefined,
            pixelSize: kind === "pixels" && !isOwn ? Math.max(ONE_PIXEL_PER_CSS_PIXEL, Math.round(LARGE_PIXEL_CSS_PX * ratio)) : undefined,
        };
    });
}
