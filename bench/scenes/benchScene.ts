import {join, resolve} from "path";
import {App} from "../../src/engine/core";
import type {DebugWorld, World} from "../../src/engine/core";
import {NO_SPLASH} from "../../src/engine/project/projectSplash";
import type {RenderPassCtor} from "../../src/engine/rendering/renderPasses";
import {MemoryPlatform} from "../../src/engine/testing/memoryPlatform";
import {nodePlatform} from "../../src/hosts/terminal";
import {overlaidFiles} from "../../tests/support/demoFrameHashLaunch";
import type {TextOverlay} from "../../tests/support/demoFrameHashLaunch";
import {DeterministicRuntime} from "../../tests/support/deterministicRuntime";
import {processorWork} from "../processorWork";
import {BENCH_DEMOS} from "./benchDemos";
import type {BenchDemo, BenchDemoName} from "./benchDemos";
import {installBenchBackend} from "./benchOutput";
import type {BenchBackend, BenchOutput} from "./benchOutput";
import {PlayedGame} from "./playedGame";
import type {BeforeFrame} from "./playedGame";

export const FRAME_MS = 1000 / 60;
const RANDOM_SEED = 20261223;
const DEMOS = resolve(__dirname, "..", "..", "demo");

export interface MeasuredGame {
    readonly entities: number;
    readonly openMs?: number;
    update(): void;
    endFrame(): Promise<void>;
    lastFrameText(): string;
}

export interface BenchRun {
    readonly game: MeasuredGame;
    readonly beforeFrame?: BeforeFrame;
}

export interface BenchScene {
    readonly name: string;
    readonly backends: readonly BenchBackend[];
    readonly crowd?: number;
    readonly warmUpFrames?: number;
    start(backend: BenchBackend, crowd?: number): Promise<BenchRun>;
}

export interface BenchProject {
    readonly demo: BenchDemoName;
    readonly backend: BenchBackend;
    readonly overlays?: Readonly<Record<string, TextOverlay>>;
    readonly prepare?: (world: World) => Promise<void>;
}

export function pendingWorkSettled(): Promise<void> {
    return new Promise(done => setImmediate(done));
}

export class BenchGame extends PlayedGame implements MeasuredGame {
    public openMs: number | undefined;

    public constructor(world: DebugWorld, private readonly output: BenchOutput, private readonly platform: MemoryPlatform, private readonly runtime: DeterministicRuntime) {
        super(world);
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
    const folder = join(DEMOS, demo), project: BenchDemo = BENCH_DEMOS[demo], {passes, systems, schemas} = project.backends[backend];
    const files = overlaidFiles(nodePlatform().files, new Map(Object.entries(overlays).map(([file, overlay]) => [join(folder, file), overlay])));
    const game = newGame(files, world => installBenchBackend(world, backend, passes));
    await prepare?.(game.world);
    await project.startProject(game.world, {directory: folder, backendSystems: systems, hostSchemas: schemas, splash: NO_SPLASH});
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
