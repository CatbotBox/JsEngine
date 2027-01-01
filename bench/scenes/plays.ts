import {EntityQuery} from "../../src/engine/core";
import {Key} from "../../src/engine/input";
import {Velocity} from "../../src/engine/motion";
import {worldSceneLoading} from "../../src/engine/scene";
import {LocalPosition} from "../../src/engine/translation";
import {steeringKeys, steeringPush} from "../../tests/support/marble/driver";
import type {Waypoint} from "../../tests/support/marble/driver";
import {BUMPER_ALLEY_MIDDLE_LANE, BUMPER_ALLEY_SOUTH_LANE} from "../../tests/support/marble/levelRoutes";
import {pinSwarmPerfLoad, SWARM_PERF_WAVE, SWARM_PERF_WAVE_ENEMIES} from "../../tests/support/swarm/perfLoad";
import {markSwarmTipsSeen} from "../../tests/support/swarm/progress";
import {ModelGrid} from "../../demo/3d/scripts/components";
import {sessionOf} from "../../demo/3d/scripts/session";
import {MarblePhase, MarbleState} from "../../demo/marble/generated/resources";
import {Marble} from "../../demo/marble/scripts/components";
import {loadMarbleLevel} from "../../demo/marble/scripts/sceneFlow";
import {markEveryTipSeen} from "../../demo/marble/scripts/tips";
import {ShopPhase, ShopState} from "../../demo/shopkeeper/generated/resources";
import {SwarmConfig, SwarmPhase, SwarmState} from "../../demo/swarm/generated/resources";
import {TanksPhase, TanksState} from "../../demo/tanks/generated/resources";
import {runRequestsOf} from "../../demo/tanks/scripts/flow/runTransitions";
import type {BeforeFrame, PlayedGame} from "./playedGame";

const TITLE_FRAMES = 30;
const SETTLE_FRAMES = 60;
const SAFE_LIVES = 99;

const SPAWNED_FRACTION = 0.6;
const FIRE_AND_MOVE_KEYS: readonly Key[] = [Key.Right, Key.Up, Key.A];

const TANKS_STAGE_WITH_MOST_BOTS = 5;
const TANKS_STRIDE_FRAMES = 25;
const TANKS_KEYS: readonly (readonly Key[])[] = [[Key.W, Key.Space], [Key.W, Key.D], [Key.Space, Key.A], [Key.S, Key.Space], [Key.D]];

const BUMPER_ALLEY_LEVEL = 5;
const WAYPOINT_REACHED_UNITS = 0.5;
const MARBLE_LAP: readonly Waypoint[] = [...BUMPER_ALLEY_SOUTH_LANE, ...BUMPER_ALLEY_MIDDLE_LANE, ...[...BUMPER_ALLEY_MIDDLE_LANE].reverse(), ...[...BUMPER_ALLEY_SOUTH_LANE].reverse()];

const SHOP_KEY_FRAMES = 40;
const SHOP_KEYS: readonly Key[] = [Key.S, Key.Enter, Key.A, Key.Enter, Key.Down];

const DEMO_3D_KEYS: readonly Key[] = [Key.Space, Key.N, Key.Space, Key.N, Key.N, Key.Space, Key.N, Key.Space];
const BOX_FRAMES = 12;
const BUGATTI_PREFAB = "bugatti.prefab.json";
const TURN_LEFT: readonly Key[] = [Key.Left];

export async function playSwarmWave(game: PlayedGame, enemies: number = SWARM_PERF_WAVE_ENEMIES): Promise<BeforeFrame> {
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
    return () => {
        state.lives = SAFE_LIVES;
    };
}

export async function playTanksStage(game: PlayedGame): Promise<BeforeFrame> {
    const state = game.world.resources.get(TanksState);
    await game.run(TITLE_FRAMES);
    game.tap(Key.Enter);
    await game.runUntil(() => state.phase === TanksPhase.Playing, "Tanks' first stage");
    state.stage = TANKS_STAGE_WITH_MOST_BOTS;
    runRequestsOf(game.world).restartStage = true;
    await game.run(SETTLE_FRAMES);
    await game.runUntil(() => state.phase === TanksPhase.Playing && state.stage === TANKS_STAGE_WITH_MOST_BOTS, "Tanks' busiest stage");
    await game.run(SETTLE_FRAMES);
    return frame => {
        state.lives = SAFE_LIVES;
        game.hold(TANKS_KEYS[Math.floor(frame / TANKS_STRIDE_FRAMES) % TANKS_KEYS.length]);
    };
}

export async function playMarbleBumpers(game: PlayedGame): Promise<BeforeFrame> {
    const world = game.world, state = world.resources.get(MarbleState), marbles = new EntityQuery(world, [Marble, LocalPosition, Velocity]);
    markEveryTipSeen(world);
    await game.runUntil(() => !worldSceneLoading(world), "Marble's title");
    await game.run(TITLE_FRAMES);
    loadMarbleLevel(world, BUMPER_ALLEY_LEVEL);
    await game.runUntil(() => state.phase === MarblePhase.Playing, "Bumper Alley");
    let waypoint = 0;
    return () => {
        const row = marbles.tryGetSingleton({position: LocalPosition, velocity: Velocity});
        if (row === undefined) return;
        const {position, velocity} = row, [x, z] = MARBLE_LAP[waypoint % MARBLE_LAP.length];
        if (Math.hypot(x - position.x, z - position.z) < WAYPOINT_REACHED_UNITS) waypoint++;
        game.hold(steeringKeys(steeringPush(x, position.x, velocity.xUnitsPerSecond), steeringPush(z, position.z, velocity.zUnitsPerSecond)));
    };
}

export async function playShopDay(game: PlayedGame): Promise<BeforeFrame> {
    await game.run(TITLE_FRAMES);
    game.tap(Key.Enter);
    await game.runUntil(() => game.world.resources.tryGet(ShopState)?.phase === ShopPhase.Haggling, "Shopkeeper's first customer");
    return frame => {
        if (frame % SHOP_KEY_FRAMES === 0) game.tap(SHOP_KEYS[frame / SHOP_KEY_FRAMES % SHOP_KEYS.length]);
    };
}

export async function play3dDemo(game: PlayedGame): Promise<BeforeFrame> {
    await game.run(TITLE_FRAMES);
    for (const key of DEMO_3D_KEYS) {
        game.tap(key);
        await game.run(TITLE_FRAMES);
    }
    return frame => {
        if (frame % BOX_FRAMES === 0) game.tap(Key.Enter);
    };
}

export async function playBugatti(game: PlayedGame): Promise<BeforeFrame> {
    await game.run(TITLE_FRAMES);
    game.tap(Key.Backspace);
    await game.run(TITLE_FRAMES);
    const grids = new EntityQuery(game.world, [ModelGrid]), models = sessionOf(game.world).catalog.models;
    const selected = () => models[grids.getSingleton({grid: ModelGrid}).grid.selectedModelIndex];
    while (!selected().prefab.sourcePath.endsWith(BUGATTI_PREFAB)) {
        game.tap(Key.N);
        await game.run(1);
    }
    game.tap(Key.Space);
    await game.runUntil(() => selected().template !== undefined, "the loaded Bugatti");
    await game.run(TITLE_FRAMES);
    return () => {
        game.hold();
        game.hold(TURN_LEFT);
    };
}
