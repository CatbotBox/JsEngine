import {EntityQuery} from "../../src/engine/core";
import {Key} from "../../src/engine/input";
import {Random} from "../../src/engine/math";
import {Velocity} from "../../src/engine/motion";
import {MemorySaveDataStore, SaveData} from "../../src/engine/saveData";
import {LocalPosition} from "../../src/engine/translation";
import {steeringKeys, steeringPush} from "../../tests/support/marble/driver";
import type {Waypoint} from "../../tests/support/marble/driver";
import {BUMPER_ALLEY_MIDDLE_LANE, BUMPER_ALLEY_SOUTH_LANE} from "../../tests/support/marble/levelRoutes";
import {pinSwarmPerfLoad, SWARM_PERF_WAVE, SWARM_PERF_WAVE_ENEMIES} from "../../tests/support/swarm/perfLoad";
import {markSwarmTipsSeen} from "../../tests/support/swarm/progress";
import {insertSaveData} from "../../tests/support/tanks/tanksSaves";
import {MarblePhase, MarbleState} from "../../demo/marble/generated/config";
import {FixedCalendarDate} from "../../demo/marble/scripts/calendarDate";
import {Marble} from "../../demo/marble/scripts/components";
import {loadMarbleLevel, marbleSceneLoading} from "../../demo/marble/scripts/sceneFlow";
import {markEveryTipSeen} from "../../demo/marble/scripts/tips";
import {ShopPhase, ShopState} from "../../demo/shopkeeper/generated/config";
import {SwarmConfig, SwarmPhase, SwarmState} from "../../demo/swarm/generated/config";
import {SWARM_CONFIG_FILE} from "../../demo/swarm/scripts/session";
import {TanksPhase, TanksState} from "../../demo/tanks/generated/config";
import {runRequestsOf} from "../../demo/tanks/scripts/flow/runTransitions";
import {ALL_BACKENDS} from "./benchOutput";
import type {BenchBackend} from "./benchOutput";
import {openDemo, withFields} from "./benchScene";
import type {BenchRun, BenchScene} from "./benchScene";

const SWARM_SEED = 20261113;
const SAFE_LIVES = 99;
const SPAWNED_FRACTION = 0.6;
const FIRE_AND_MOVE_KEYS: readonly Key[] = [Key.Right, Key.Up, Key.A];
const TITLE_FRAMES = 30;
const SETTLE_FRAMES = 60;

const TANKS_STAGE_WITH_MOST_BOTS = 5;
const TANKS_STRIDE_FRAMES = 25;
const TANKS_KEYS: readonly (readonly Key[])[] = [[Key.W, Key.Space], [Key.W, Key.D], [Key.Space, Key.A], [Key.S, Key.Space], [Key.D]];

const BUMPER_ALLEY_LEVEL = 5;
const MARBLE_DATE = "2026-11-16";
const WAYPOINT_REACHED_UNITS = 0.5;
const MARBLE_LAP: readonly Waypoint[] = [...BUMPER_ALLEY_SOUTH_LANE, ...BUMPER_ALLEY_MIDDLE_LANE, ...[...BUMPER_ALLEY_MIDDLE_LANE].reverse(), ...[...BUMPER_ALLEY_SOUTH_LANE].reverse()];

const SHOP_SEED = 20261209;
const SHOP_KEY_FRAMES = 40;
const SHOP_KEYS: readonly Key[] = [Key.S, Key.Enter, Key.A, Key.Enter, Key.Down];

async function startSwarmWave(backend: BenchBackend, enemies: number = SWARM_PERF_WAVE_ENEMIES): Promise<BenchRun> {
    const game = await openDemo({demo: "swarm", backend, overlays: {[SWARM_CONFIG_FILE]: withFields(fields => {
        fields.randomSeed = SWARM_SEED;
    })}});
    const state = game.world.resources.get(SwarmState), config = game.world.resources.get(SwarmConfig);
    markSwarmTipsSeen(game.world);
    await game.run(TITLE_FRAMES);
    game.tap(Key.Enter);
    await game.runUntil(() => state.phase === SwarmPhase.Playing, "Swarm's first wave");
    pinSwarmPerfLoad(config);
    config.waves.enemyCount.base = config.waves.enemyCount.max = enemies;
    state.wave = SWARM_PERF_WAVE;
    state.lives = SAFE_LIVES;
    game.hold(FIRE_AND_MOVE_KEYS);
    await game.runUntil(() => state.waveEnemyTarget > 0 && state.waveEnemiesSpawned >= state.waveEnemyTarget * SPAWNED_FRACTION, "Swarm's late wave");
    return {
        game,
        beforeFrame: () => {
            state.lives = SAFE_LIVES;
        },
    };
}

async function startTanksBattle(backend: BenchBackend): Promise<BenchRun> {
    const game = await openDemo({demo: "tanks", backend, prepare: async world => {
        await insertSaveData(world);
    }});
    const state = game.world.resources.get(TanksState);
    await game.run(TITLE_FRAMES);
    game.tap(Key.Enter);
    await game.runUntil(() => state.phase === TanksPhase.Playing, "Tanks' first stage");
    state.stage = TANKS_STAGE_WITH_MOST_BOTS;
    runRequestsOf(game.world).restartStage = true;
    await game.run(SETTLE_FRAMES);
    await game.runUntil(() => state.phase === TanksPhase.Playing && state.stage === TANKS_STAGE_WITH_MOST_BOTS, "Tanks' busiest stage");
    await game.run(SETTLE_FRAMES);
    return {
        game,
        beforeFrame: frame => {
            state.lives = SAFE_LIVES;
            game.hold(TANKS_KEYS[Math.floor(frame / TANKS_STRIDE_FRAMES) % TANKS_KEYS.length]);
        },
    };
}

async function startMarbleBumpers(backend: BenchBackend): Promise<BenchRun> {
    const game = await openDemo({demo: "marble", backend, prepare: async world => {
        world.resources.insert(new FixedCalendarDate()).text = MARBLE_DATE;
    }});
    const world = game.world, state = world.resources.get(MarbleState), marbles = new EntityQuery(world, [Marble, LocalPosition, Velocity]);
    markEveryTipSeen(world);
    await game.runUntil(() => !marbleSceneLoading(world), "Marble's title");
    await game.run(TITLE_FRAMES);
    loadMarbleLevel(world, BUMPER_ALLEY_LEVEL);
    await game.runUntil(() => state.phase === MarblePhase.Playing, "Bumper Alley");
    let waypoint = 0;
    return {
        game,
        beforeFrame: () => {
            const row = marbles.tryGetSingleton({position: LocalPosition, velocity: Velocity});
            if (row === undefined) return;
            const {position, velocity} = row, [x, z] = MARBLE_LAP[waypoint % MARBLE_LAP.length];
            if (Math.hypot(x - position.x, z - position.z) < WAYPOINT_REACHED_UNITS) waypoint++;
            game.hold(steeringKeys(steeringPush(x, position.x, velocity.xUnitsPerSecond), steeringPush(z, position.z, velocity.zUnitsPerSecond)));
        },
    };
}

async function startShopDay(backend: BenchBackend): Promise<BenchRun> {
    const game = await openDemo({demo: "shopkeeper", backend, prepare: async world => {
        world.resources.insert(await SaveData.open(new MemorySaveDataStore()));
        world.resources.insert(new Random(SHOP_SEED));
    }});
    await game.run(TITLE_FRAMES);
    game.tap(Key.Enter);
    await game.runUntil(() => game.world.resources.tryGet(ShopState)?.phase === ShopPhase.Haggling, "Shopkeeper's first customer");
    return {
        game,
        beforeFrame: frame => {
            if (frame % SHOP_KEY_FRAMES === 0) game.tap(SHOP_KEYS[frame / SHOP_KEY_FRAMES % SHOP_KEYS.length]);
        },
    };
}

export const GAME_SCENES: readonly BenchScene[] = [
    {name: "swarm late wave", backends: ALL_BACKENDS, crowd: SWARM_PERF_WAVE_ENEMIES, start: startSwarmWave},
    {name: "tanks stage 6", backends: ALL_BACKENDS, start: startTanksBattle},
    {name: "marble bumper alley", backends: ALL_BACKENDS, start: startMarbleBumpers},
    {name: "shopkeeper day", backends: ALL_BACKENDS, start: startShopDay},
];
