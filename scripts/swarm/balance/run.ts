import {join} from "path";
import {App} from "../../../src/engine/core";
import type {World} from "../../../src/engine/core";
import {HostCommands} from "../../../src/engine/hostCommands";
import type {HostCommandPlayer} from "../../../src/engine/hostCommands";
import {Input, Key, NO_MODIFIERS} from "../../../src/engine/input";
import type {SchemaEntry} from "../../../src/engine/scene";
import {MemoryPlatform} from "../../../src/engine/testing/memoryPlatform";
import {nodePlatform} from "../../../src/hosts/terminal";
import {backendTypeNames} from "../../../src/toolchain/generate/reachability";
import {startProject} from "../../../demo/swarm/generated/game";
import {SwarmConfig, SwarmPhase, SwarmRunOptions, SwarmState} from "../../../demo/swarm/generated/resources";
import {unlockOption, UnlockedOption} from "../../../demo/swarm/scripts/progress/progress";
import {RunOutcome} from "./runTypes";
import type {RunJob, RunResult} from "./runTypes";
import {RunPlayer} from "./runPlayer";
import {applyOverrides} from "../../balance/configOverrides";
import {FRAME_MS, nextTask} from "../../balance/frames";

const SWARM_DIRECTORY = join(__dirname, "..", "..", "..", "demo", "swarm");
const NO_BACKEND_SYSTEMS = [] as const;
const HEADLESS_HOST_SCHEMAS: readonly SchemaEntry[] = [{kind: "otherBackendTypes", names: backendTypeNames()}];
const SILENT_PLAYER: HostCommandPlayer = {play: () => undefined};
const MAX_SCENE_FRAMES = 120;
const NO_SCORE = 0;
const NO_WAVE = 0;
const NO_SECONDS = 0;

async function stepUntil(world: World, done: () => boolean, what: string): Promise<void> {
    for (let frame = 0; frame < MAX_SCENE_FRAMES && !done(); frame++) {
        world.step(FRAME_MS);
        await nextTask();
    }
    if (!done()) throw new Error(`Swarm did not reach ${what} within ${MAX_SCENE_FRAMES} frames`);
}

async function startedWorld(job: RunJob): Promise<World> {
    const world = new App({platform: new MemoryPlatform({fileSource: nodePlatform().files, inflate: nodePlatform().inflate})}).createWorld();
    await startProject(world, {directory: SWARM_DIRECTORY, backendSystems: NO_BACKEND_SYSTEMS, hostSchemas: HEADLESS_HOST_SCHEMAS});
    world.resources.getOrCreate(HostCommands).player = SILENT_PLAYER;
    const state = world.resources.get(SwarmState);
    await stepUntil(world, () => state.phase === SwarmPhase.Title, "the title screen");
    const config = world.resources.get(SwarmConfig), settings = job.settings;
    for (const model of config.shipModels) unlockOption(world, UnlockedOption.Ship, model.name);
    for (const difficulty of config.difficulties) unlockOption(world, UnlockedOption.Difficulty, difficulty.name);
    applyOverrides(config, settings.overrides);
    config.randomSeed = settings.seed;
    config.arena.fallbackScreenColumns = settings.arenaColumns;
    config.arena.fallbackScreenRows = settings.arenaRows;
    const options = world.resources.get(SwarmRunOptions);
    options.ship = settings.ship;
    options.difficulty = settings.difficulty;
    const input = world.resources.getOrCreate(Input);
    input.enqueue({type: "keyDown", key: Key.Enter, repeat: false, ...NO_MODIFIERS});
    input.enqueue({type: "keyUp", key: Key.Enter, ...NO_MODIFIERS});
    await stepUntil(world, () => state.phase === SwarmPhase.Playing, "a running game");
    return world;
}

function failedResult(job: RunJob, error: unknown): RunResult {
    return {
        label: job.label, seed: job.settings.seed, outcome: RunOutcome.Failed, waveReached: NO_WAVE, deathCause: null, seconds: NO_SECONDS, score: NO_SCORE, kills: NO_SCORE,
        augments: {}, offers: [], hits: [], bosses: [], error: error instanceof Error ? `${error.message}\n${error.stack}` : String(error),
    };
}

export async function playRun(job: RunJob): Promise<RunResult> {
    let world: World | undefined;
    try {
        world = await startedWorld(job);
        return await new RunPlayer(world, job).play();
    } catch (error) {
        return failedResult(job, error);
    } finally {
        world?.stop();
    }
}
