import {join} from "path";
import {App, EntityQuery} from "../../../src/engine/core";
import type {World} from "../../../src/engine/core";
import {HostCommands} from "../../../src/engine/hostCommands";
import type {HostCommandPlayer} from "../../../src/engine/hostCommands";
import {MemorySaveDataStore, SaveData, saveDocumentText} from "../../../src/engine/saveData";
import {SceneLoader} from "../../../src/engine/scene";
import type {SchemaEntry} from "../../../src/engine/scene";
import {MemoryPlatform} from "../../../src/engine/testing/memoryPlatform";
import {nodePlatform} from "../../../src/hosts/terminal";
import {backendTypeNames} from "../../../src/toolchain/generate/reachability";
import {startProject} from "../../../demo/tanks/generated/game";
import {TanksConfig, TanksPhase, TanksRun, TanksRunOptions, TanksState} from "../../../demo/tanks/generated/resources";
import {NO_PLAYER, Tank} from "../../../demo/tanks/scripts/components";
import {runRequestsOf} from "../../../demo/tanks/scripts/flow/runTransitions";
import {TITLE_SCENE_FILE} from "../../../demo/tanks/scripts/flow/runPhases";
import {TIPS_DOCUMENT} from "../../../demo/tanks/scripts/progress/saveDocuments";
import {applyOverrides} from "../../balance/configOverrides";
import {FRAME_MS} from "../../balance/frames";
import {sceneLoadsSettled} from "./sceneLoadsSettled";
import {RunPlayer} from "./runPlayer";
import {RunScope} from "./runTypes";
import type {RunJob, RunResult, RunSettings} from "./runTypes";

const TANKS_DIRECTORY = join(__dirname, "..", "..", "..", "demo", "tanks");
const NO_BACKEND_SYSTEMS = [] as const;
const HEADLESS_HOST_SCHEMAS: readonly SchemaEntry[] = [{kind: "otherBackendTypes", names: backendTypeNames()}];
const SILENT_PLAYER: HostCommandPlayer = {play: () => undefined};
const MAX_SCENE_FRAMES = 240;
const NO_SCORE = 0;
const FIRST_STAGE_NUMBER = 1;

async function stepUntil(world: World, done: () => boolean, what: string): Promise<void> {
    for (let frame = 0; frame < MAX_SCENE_FRAMES && !done(); frame++) {
        await sceneLoadsSettled(world);
        world.step(FRAME_MS);
    }
    if (!done()) throw new Error(`Tanks did not reach ${what} within ${MAX_SCENE_FRAMES} frames`);
}

function hasPlayerTank(world: World): boolean {
    const query = new EntityQuery(world, [Tank]);
    let found = false;
    query.stream({read: {tank: Tank}}).consume(({tank}) => {
        found ||= tank.playerNumber !== NO_PLAYER;
    });
    query.dispose();
    return found;
}

function tipsSeenStore(): MemorySaveDataStore {
    return new MemorySaveDataStore([[TIPS_DOCUMENT.key, saveDocumentText(TIPS_DOCUMENT.version, {seen: true})]]);
}

export async function insertTipsSeenSaveData(world: World): Promise<void> {
    world.resources.insert(await SaveData.open(tipsSeenStore()));
}

export async function enterFirstStage(world: World, settings: RunSettings): Promise<void> {
    const state = world.resources.get(TanksState);
    await stepUntil(world, () => state.phase === TanksPhase.Title && world.resources.get(SceneLoader).active()?.path === TITLE_SCENE_FILE, "the title screen");
    await sceneLoadsSettled(world);
    const config = world.resources.get(TanksConfig);
    applyOverrides(config, settings.overrides);
    config.bot.randomSeed = settings.seed;
    const options = world.resources.get(TanksRunOptions), survival = settings.scope === RunScope.Survival;
    options.difficulty = settings.difficulty;
    options.run = survival ? TanksRun.Survival : TanksRun.Campaign;
    runRequestsOf(world).start = true;
    await stepUntil(world, () => state.phase === TanksPhase.Playing && hasPlayerTank(world), "the first stage");
    if (survival || settings.firstStage === state.stage) return;
    state.stage = settings.firstStage;
    runRequestsOf(world).restartStage = true;
    await stepUntil(world, () => state.phase === TanksPhase.Starting, "a stage restart");
    await stepUntil(world, () => state.phase === TanksPhase.Playing && hasPlayerTank(world), `stage ${settings.firstStage + FIRST_STAGE_NUMBER}`);
}

async function startedWorld(job: RunJob): Promise<World> {
    const world = new App({platform: new MemoryPlatform({fileSource: nodePlatform().files})}).createWorld();
    await insertTipsSeenSaveData(world);
    await startProject(world, {directory: TANKS_DIRECTORY, backendSystems: NO_BACKEND_SYSTEMS, hostSchemas: HEADLESS_HOST_SCHEMAS});
    world.resources.getOrCreate(HostCommands).player = SILENT_PLAYER;
    await enterFirstStage(world, job.settings);
    return world;
}

function failedResult(job: RunJob, error: unknown): RunResult {
    return {label: job.label, seed: job.settings.seed, stages: [], score: NO_SCORE, error: error instanceof Error ? `${error.message}\n${error.stack}` : String(error)};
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
