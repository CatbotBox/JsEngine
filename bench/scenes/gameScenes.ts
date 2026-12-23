import {Random} from "../../src/engine/math";
import {MemorySaveDataStore, SaveData} from "../../src/engine/saveData";
import {SWARM_PERF_WAVE_ENEMIES} from "../../tests/support/swarm/perfLoad";
import {insertSaveData} from "../../tests/support/tanks/tanksSaves";
import {FixedCalendarDate} from "../../demo/marble/scripts/calendarDate";
import {SWARM_CONFIG_FILE} from "../../demo/swarm/scripts/session";
import {ALL_BACKENDS} from "./benchOutput";
import type {BenchBackend} from "./benchOutput";
import {openDemo, withFields} from "./benchScene";
import type {BenchRun, BenchScene} from "./benchScene";
import {playMarbleBumpers, playShopDay, playSwarmWave, playTanksStage} from "./plays";

const SWARM_SEED = 20261113;
const MARBLE_DATE = "2026-11-16";
const SHOP_SEED = 20261209;

async function startSwarmWave(backend: BenchBackend, enemies?: number): Promise<BenchRun> {
    const game = await openDemo({demo: "swarm", backend, overlays: {[SWARM_CONFIG_FILE]: withFields(fields => {
        fields.randomSeed = SWARM_SEED;
    })}});
    return {game, beforeFrame: await playSwarmWave(game, enemies)};
}

async function startTanksBattle(backend: BenchBackend): Promise<BenchRun> {
    const game = await openDemo({demo: "tanks", backend, prepare: async world => {
        await insertSaveData(world);
    }});
    return {game, beforeFrame: await playTanksStage(game)};
}

async function startMarbleBumpers(backend: BenchBackend): Promise<BenchRun> {
    const game = await openDemo({demo: "marble", backend, prepare: async world => {
        world.resources.insert(new FixedCalendarDate()).text = MARBLE_DATE;
    }});
    return {game, beforeFrame: await playMarbleBumpers(game)};
}

async function startShopDay(backend: BenchBackend): Promise<BenchRun> {
    const game = await openDemo({demo: "shopkeeper", backend, prepare: async world => {
        world.resources.insert(await SaveData.open(new MemorySaveDataStore()));
        world.resources.insert(new Random(SHOP_SEED));
    }});
    return {game, beforeFrame: await playShopDay(game)};
}

export const GAME_SCENES: readonly BenchScene[] = [
    {name: "swarm late wave", backends: ALL_BACKENDS, crowd: SWARM_PERF_WAVE_ENEMIES, start: startSwarmWave},
    {name: "tanks stage 6", backends: ALL_BACKENDS, start: startTanksBattle},
    {name: "marble bumper alley", backends: ALL_BACKENDS, start: startMarbleBumpers},
    {name: "shopkeeper day", backends: ALL_BACKENDS, start: startShopDay},
];
