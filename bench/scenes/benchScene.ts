import {join, resolve} from "path";
import {App} from "../../src/engine/core";
import type {DebugWorld, System, SystemCtor} from "../../src/engine/core";
import {Input, NO_MODIFIERS} from "../../src/engine/input";
import type {Key} from "../../src/engine/input";
import {NO_SPLASH} from "../../src/engine/project/projectSplash";
import type {StartProject} from "../../src/engine/project/startGameTypes";
import type {RenderPassCtor} from "../../src/engine/rendering/renderPasses";
import type {SchemaEntry} from "../../src/engine/scene";
import {MemoryPlatform} from "../../src/engine/testing/memoryPlatform";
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
import {overlaidFiles} from "../../tests/support/demoFrameHashLaunch";
import type {TextOverlay} from "../../tests/support/demoFrameHashLaunch";
import {DeterministicRuntime} from "../../tests/support/deterministicRuntime";
import {processorWork} from "../processorWork";
import {installBenchBackend} from "./benchOutput";
import type {BenchBackend, BenchOutput} from "./benchOutput";

export const FRAME_MS = 1000 / 60;
const RANDOM_SEED = 20261223;
const DEMOS = resolve(__dirname, "..", "..", "demo");
const MAX_SETUP_FRAMES = 6000;
const NO_KEYS: readonly Key[] = [];
const NOT_REPEATED = false;

export interface MeasuredGame {
    readonly entities: number;
    readonly openMs?: number;
    update(): void;
    endFrame(): Promise<void>;
    lastFrameText(): string;
}

export interface BenchRun {
    readonly game: MeasuredGame;
    beforeFrame?(frame: number): void;
}

export interface BenchScene {
    readonly name: string;
    readonly backends: readonly BenchBackend[];
    readonly crowd?: number;
    start(backend: BenchBackend, crowd?: number): Promise<BenchRun>;
}

export interface BenchProject {
    readonly demo: string;
    readonly backend: BenchBackend;
    readonly overlays?: Readonly<Record<string, TextOverlay>>;
    readonly prepare?: (world: DebugWorld) => Promise<void>;
}

export function pendingWorkSettled(): Promise<void> {
    return new Promise(done => setImmediate(done));
}

export class BenchGame implements MeasuredGame {
    public readonly input: Input;
    public openMs: number | undefined;
    private held = new Set<Key>();

    public constructor(public readonly world: DebugWorld, private readonly output: BenchOutput, private readonly platform: MemoryPlatform, private readonly runtime: DeterministicRuntime) {
        this.input = world.resources.getOrCreate(Input);
    }

    public get entities(): number {
        return this.world.enabledEntityCount;
    }

    public lastFrameText(): string {
        return this.output.lastFrameText();
    }

    public update(): void {
        this.world.step(FRAME_MS);
    }

    public async endFrame(): Promise<void> {
        this.platform.advance(FRAME_MS);
        this.runtime.advance(FRAME_MS);
        this.output.endFrame();
        await pendingWorkSettled();
    }

    public async run(frames: number): Promise<void> {
        for (let frame = 0; frame < frames; frame++) {
            this.update();
            await this.endFrame();
        }
    }

    public async runUntil(reached: () => boolean, goal: string): Promise<void> {
        for (let frame = 0; frame < MAX_SETUP_FRAMES; frame++) {
            if (reached()) return;
            await this.run(1);
        }
        throw new Error(`${goal} was not reached within ${MAX_SETUP_FRAMES} frames`);
    }

    public tap(key: Key): void {
        this.input.enqueue({type: "keyDown", key, repeat: NOT_REPEATED, ...NO_MODIFIERS});
        this.input.enqueue({type: "keyUp", key, ...NO_MODIFIERS});
    }

    public hold(keys: readonly Key[] = NO_KEYS): void {
        const next = new Set(keys);
        for (const key of this.held) if (!next.has(key)) this.input.enqueue({type: "keyUp", key, ...NO_MODIFIERS});
        for (const key of next) if (!this.held.has(key)) this.input.enqueue({type: "keyDown", key, repeat: NOT_REPEATED, ...NO_MODIFIERS});
        this.held = next;
    }
}

function newGame(files = nodePlatform().files, install: (world: DebugWorld) => BenchOutput): BenchGame {
    const runtime = new DeterministicRuntime(), platform = new MemoryPlatform({fileSource: files, inflate: nodePlatform().inflate});
    runtime.install(RANDOM_SEED);
    const world = new App({platform}).createDebugWorld();
    return new BenchGame(world, install(world), platform, runtime);
}

export function openEmptyWorld(backend: BenchBackend, passes: readonly RenderPassCtor[]): BenchGame {
    return newGame(undefined, world => installBenchBackend(world, backend, passes));
}

export function openHeadlessWorld(): BenchGame {
    return newGame(undefined, () => ({endFrame: () => undefined, lastFrameText: () => "headless"}));
}

export async function openDemo({demo, backend, overlays = {}, prepare}: BenchProject): Promise<BenchGame> {
    const startMs = processorWork().threadMs;
    const folder = join(DEMOS, demo), systemsFile = generatedBackendSystemsFile(backend);
    const files = overlaidFiles(nodePlatform().files, new Map(Object.entries(overlays).map(([file, overlay]) => [join(folder, file), overlay])));
    const game = newGame(files, world => installBenchBackend(world, backend, projectModuleExport(folder, systemsFile, generatedBackendPassesExport(backend)) as readonly RenderPassCtor[]));
    await prepare?.(game.world);
    await (projectModuleExport(folder, DEFAULT_ENTRY_FILE, START_PROJECT_EXPORT) as StartProject)(game.world, {
        directory: folder,
        backendSystems: projectModuleExport(folder, systemsFile, generatedBackendSystemsExport(backend)) as readonly SystemCtor<System>[],
        hostSchemas: projectModuleExport(folder, generatedBackendSchemasFile(backend), generatedBackendSchemasExport(backend)) as readonly SchemaEntry[],
        splash: NO_SPLASH,
    });
    await game.run(1);
    game.openMs = processorWork().threadMs - startMs;
    return game;
}

export function withFields(change: (fields: Record<string, unknown>) => void): TextOverlay {
    return text => {
        const document = JSON.parse(text) as {fields: Record<string, unknown>};
        change(document.fields);
        return JSON.stringify(document);
    };
}
