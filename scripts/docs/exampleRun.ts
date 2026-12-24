import {existsSync} from "fs";
import {join, resolve} from "path";
import {copyCellFrame, installCellsBackend} from "../../src/backends/cells";
import type {CellFrame, CellPresenter, CellPresenterSize} from "../../src/backends/cells";
import {installPixelsBackend} from "../../src/backends/pixels";
import type {PixelFrame, PixelPresenter, PixelPresenterSize} from "../../src/backends/pixels";
import {App} from "../../src/engine/core";
import type {DebugWorld, System, SystemCtor} from "../../src/engine/core";
import {Input} from "../../src/engine/input";
import type {HostedProjectTable} from "../../src/engine/hostedWorlds";
import type {StartedGame, StartProject} from "../../src/engine/project";
import type {RenderPassCtor} from "../../src/engine/rendering";
import type {SchemaEntry} from "../../src/engine/scene";
import {MemoryPlatform} from "../../src/engine/testing/memoryPlatform";
import {nodePlatform} from "../../src/hosts/terminal";

interface BackendModules {
    readonly passes: readonly RenderPassCtor[];
    readonly backendSystems: readonly SystemCtor<System>[];
    readonly hostSchemas: readonly SchemaEntry[];
    readonly hostedProjects: HostedProjectTable | undefined;
}

export interface ExampleRun<Frame> {
    readonly world: DebugWorld;
    readonly input: Input;
    readonly game: StartedGame;
    lastFrame(): Frame | undefined;
    runTicks(count: number): void;
}

export interface PixelExampleRun extends ExampleRun<PixelFrame> {
    readonly presenter: LatestPixelFrame;
}

export const DOCS_FOLDER = resolve(__dirname, "..", "..", "docs");

const GENERATED_FOLDER = "generated";
const DEFAULT_PIXEL_SIZE: PixelPresenterSize = {widthPx: 640, heightPx: 400};
const DEFAULT_CELL_SIZE: CellPresenterSize = {columns: 80, rows: 24};
const MS_PER_SECOND = 1000;
const TICKS_PER_SECOND = 60;
const TICK_MS = MS_PER_SECOND / TICKS_PER_SECOND;

const startedWorlds = new Set<DebugWorld>();

export type WorldPreparation = (world: DebugWorld) => void;

function changeNothing(): void {
}

class LatestCellFrame implements CellPresenter {
    public frame: CellFrame | undefined = undefined;

    public constructor(private readonly shownSize: CellPresenterSize) {
    }

    public size(): CellPresenterSize {
        return this.shownSize;
    }

    public onResize(): () => void {
        return () => undefined;
    }

    public start(): void {
    }

    public stop(): void {
    }

    public present(frame: CellFrame): void {
        this.frame = copyCellFrame(frame);
    }
}

export class LatestPixelFrame implements PixelPresenter {
    public frame: PixelFrame | undefined = undefined;
    public frameCount = 0;

    private readonly resizeListeners = new Set<() => void>();

    public constructor(private shownSize: PixelPresenterSize) {
    }

    public size(): PixelPresenterSize {
        return this.shownSize;
    }

    public onResize(listener: () => void): () => void {
        this.resizeListeners.add(listener);
        return () => this.resizeListeners.delete(listener);
    }

    public resize(widthPx: number, heightPx: number): void {
        this.shownSize = {widthPx, heightPx};
        for (const listener of this.resizeListeners) listener();
    }

    public start(): void {
    }

    public stop(): void {
    }

    public present(frame: PixelFrame): void {
        this.frame = frame;
        this.frameCount++;
    }
}

function generatedFile(directory: string, name: string): string {
    return join(DOCS_FOLDER, directory, GENERATED_FOLDER, name);
}

async function hostedProjectsOf(directory: string, backend: string, name: string): Promise<HostedProjectTable | undefined> {
    const file = generatedFile(directory, `projects.${backend}`);
    return existsSync(`${file}.ts`) ? (await import(file) as Readonly<Record<string, HostedProjectTable>>)[name] : undefined;
}

async function startIn(world: DebugWorld, directory: string, modules: BackendModules, hostStartScene: string | undefined): Promise<StartedGame> {
    const {startProject} = await import(generatedFile(directory, "game")) as {readonly startProject: StartProject};
    return await startProject(world, {directory: join(DOCS_FOLDER, directory), backendSystems: modules.backendSystems, hostSchemas: modules.hostSchemas, hostedProjects: modules.hostedProjects, hostStartScene});
}

function exampleWorld(): {readonly world: DebugWorld, readonly platform: MemoryPlatform} {
    const host = nodePlatform();
    const platform = new MemoryPlatform({fileSource: host.files, inflate: host.inflate});
    const world = new App({platform}).createDebugWorld();
    startedWorlds.add(world);
    return {world, platform};
}

export function stopExampleWorlds(): void {
    for (const world of startedWorlds) world.stop();
    startedWorlds.clear();
}

export function keepExampleWorld(world: DebugWorld): () => void {
    startedWorlds.delete(world);
    return () => world.stop();
}

function runOf<Frame>(world: DebugWorld, platform: MemoryPlatform, game: StartedGame, lastFrame: () => Frame | undefined): ExampleRun<Frame> {
    return {
        world,
        game,
        input: world.resources.getOrCreate(Input),
        lastFrame,
        runTicks: count => {
            for (let tick = 0; tick < count; tick++) {
                platform.advance(TICK_MS);
                world.step(TICK_MS);
            }
        },
    };
}

export async function runExampleOnPixels(directory: string, size: PixelPresenterSize = DEFAULT_PIXEL_SIZE, prepare: WorldPreparation = changeNothing, startScene?: string): Promise<PixelExampleRun> {
    const {world, platform} = exampleWorld();
    const presenter = new LatestPixelFrame(size);
    const {generatedPixelsPasses, generatedPixelsSystems} = await import(generatedFile(directory, "systems.pixels"));
    const {generatedPixelsSchemas} = await import(generatedFile(directory, "schemas.pixels"));
    installPixelsBackend(world, presenter, generatedPixelsPasses);
    prepare(world);
    const game = await startIn(world, directory, {passes: generatedPixelsPasses, backendSystems: generatedPixelsSystems, hostSchemas: generatedPixelsSchemas, hostedProjects: await hostedProjectsOf(directory, "pixels", "generatedPixelsHostedProjects")}, startScene);
    return {...runOf(world, platform, game, () => presenter.frame), presenter};
}

export async function runExampleOnCells(directory: string, size: CellPresenterSize = DEFAULT_CELL_SIZE, prepare: WorldPreparation = changeNothing, startScene?: string): Promise<ExampleRun<CellFrame>> {
    const {world, platform} = exampleWorld();
    const presenter = new LatestCellFrame(size);
    const {generatedCellsPasses, generatedCellsSystems} = await import(generatedFile(directory, "systems.cells"));
    const {generatedCellsSchemas} = await import(generatedFile(directory, "schemas.cells"));
    installCellsBackend(world, presenter, generatedCellsPasses);
    prepare(world);
    const game = await startIn(world, directory, {passes: generatedCellsPasses, backendSystems: generatedCellsSystems, hostSchemas: generatedCellsSchemas, hostedProjects: await hostedProjectsOf(directory, "cells", "generatedCellsHostedProjects")}, startScene);
    return runOf(world, platform, game, () => presenter.frame);
}
