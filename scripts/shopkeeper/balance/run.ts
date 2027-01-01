import {join} from "path";
import {App} from "../../../src/engine/core";
import type {World} from "../../../src/engine/core";
import {HostCommands} from "../../../src/engine/hostCommands";
import type {HostCommandPlayer} from "../../../src/engine/hostCommands";
import {Random} from "../../../src/engine/math";
import {MemorySaveDataStore, SaveData} from "../../../src/engine/saveData";
import type {SchemaEntry} from "../../../src/engine/scene";
import {MemoryPlatform} from "../../../src/engine/testing/memoryPlatform";
import {nodePlatform} from "../../../src/hosts/terminal";
import {backendTypeNames} from "../../../src/toolchain/generate/reachability";
import {ShopConfig, ShopPeople} from "../../../demo/shopkeeper/generated/resources";
import {startProject} from "../../../demo/shopkeeper/generated/game";
import {startNewShop} from "../../../demo/shopkeeper/scripts/shopRules";
import {applyOverrides} from "../../balance/configOverrides";
import type {ConfigOverride} from "../../balance/configOverrides";
import {RunPlayer} from "./runPlayer";
import {RunOutcome} from "./runTypes";
import type {RunJob, RunResult, VisitCounts} from "./runTypes";

const SHOPKEEPER_DIRECTORY = join(__dirname, "..", "..", "..", "demo", "shopkeeper");
const NO_BACKEND_SYSTEMS = [] as const;
const HEADLESS_HOST_SCHEMAS: readonly SchemaEntry[] = [{kind: "otherBackendTypes", names: backendTypeNames()}];
const SILENT_PLAYER: HostCommandPlayer = {play: () => undefined};
const NO_COUNTS: VisitCounts = {customers: 0, sales: 0, asks: 0, walkOuts: 0, missed: 0, restocks: 0, deliveries: 0, deliveryGold: 0, askedOnce: 0};
const PEOPLE_PREFIX = "people.";
const NO_DAYS = 0;
const NO_MINUTES = 0;

async function startedWorld(job: RunJob): Promise<World> {
    const world = new App({platform: new MemoryPlatform({fileSource: nodePlatform().files, inflate: nodePlatform().inflate})}).createWorld();
    world.resources.insert(await SaveData.open(new MemorySaveDataStore()));
    world.resources.insert(new Random(job.settings.seed));
    await startProject(world, {directory: SHOPKEEPER_DIRECTORY, backendSystems: NO_BACKEND_SYSTEMS, hostSchemas: HEADLESS_HOST_SCHEMAS});
    world.resources.getOrCreate(HostCommands).player = SILENT_PLAYER;
    const isForPeople = ([path]: ConfigOverride): boolean => path.startsWith(PEOPLE_PREFIX);
    applyOverrides(world.resources.get(ShopConfig), job.settings.overrides.filter(override => !isForPeople(override)));
    applyOverrides(world.resources.get(ShopPeople), job.settings.overrides.filter(isForPeople).map(([path, value]) => [path.slice(PEOPLE_PREFIX.length), value] as const));
    startNewShop(world, job.settings.difficulty);
    return world;
}

function failedResult(job: RunJob, error: unknown): RunResult {
    return {
        label: job.label, seed: job.settings.seed, outcome: RunOutcome.Failed, days: NO_DAYS, minutes: NO_MINUTES, upgrades: [], counts: NO_COUNTS, forms: {}, goals: [], lots: [],
        error: error instanceof Error ? `${error.message}\n${error.stack}` : String(error),
    };
}

export async function playRun(job: RunJob): Promise<RunResult> {
    let world: World | undefined;
    try {
        world = await startedWorld(job);
        return new RunPlayer(world, job).play();
    } catch (error) {
        return failedResult(job, error);
    } finally {
        world?.stop();
    }
}
