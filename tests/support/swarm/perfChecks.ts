import type {DebugWorld} from "../../../src/engine/core";
import {Key} from "../../../src/engine/input";
import {expect, log} from "./report";
import {EnemyShot} from "../../../demo/swarm/scripts/enemies/enemyComponents";
import {BossKind, SwarmConfig} from "../../../demo/swarm/generated/resources";
import {pinSwarmPerfLoad} from "./perfLoad";
import {bossHitPointsAt} from "../../../demo/swarm/scripts/bosses/bossWaves";
import {HALF} from "../../../src/engine/math/units";
import {FRAME_MS, INCLUDING_BOSSES, MS_DECIMALS, NO_KEYS, ONE_BOSS} from "./testConstants";
import {SwarmDriver} from "./driver";
import {awaitBossWave, firstWaveOf} from "./bossChecks";
import {countOf, destroyEnemies} from "./entities";

const PERF_MEASURED_FRAMES = 120;
const SECOND_CYCLE = 1;
const BOSS_PERF_WARMUP_FRAMES = 60;
const BOSS_WAVE_STEP_BUDGET_MS = 50;

export function stepTimesMs(world: DebugWorld, afterStep: () => void): number[] {
    const times: number[] = [];
    for (let frame = 0; frame < PERF_MEASURED_FRAMES; frame++) {
        const started = performance.now();
        world.step(FRAME_MS);
        times.push(performance.now() - started);
        afterStep();
    }
    return times;
}

export function describeStepTimes(times: readonly number[], budgetMs: number): string {
    const mean = times.reduce((sum, value) => sum + value, 0) / times.length;
    return `step median ${median(times).toFixed(MS_DECIMALS)} ms, mean ${mean.toFixed(MS_DECIMALS)} ms, max ${Math.max(...times).toFixed(MS_DECIMALS)} ms (budget ${budgetMs} ms)`;
}

export function sampleBossWave(world: DebugWorld, driver: SwarmDriver, config: SwarmConfig, afterStep: () => void): void {
    const bosses = config.bosses, stats = bosses.hiveQueen.stats;
    const wave = firstWaveOf(config, BossKind.HiveQueen) + bosses.order.length * bosses.everyWaves;
    const queen = awaitBossWave(world, driver, wave, ONE_BOSS)[0];
    const returnHitPoints = bossHitPointsAt(stats, SECOND_CYCLE);
    expect(queen !== undefined && queen.boss.kind === BossKind.HiveQueen && queen.enemy.hitPoints === returnHitPoints && returnHitPoints > stats.hitPoints,
        `the ${stats.name} returns on wave ${wave} with more hit points (${queen?.enemy.hitPoints}, first ${stats.hitPoints})`);
    if (queen === undefined) return;
    queen.enemy.hitPoints = Math.floor(queen.boss.maxHitPoints * stats.phaseTwoHitPointFraction);
    driver.hold([Key.Right, Key.Up]);
    driver.step(BOSS_PERF_WARMUP_FRAMES);
    const times = stepTimesMs(world, afterStep);
    const medianMs = median(times);
    log(`boss wave ${wave}: ${stats.name} in phase ${queen.boss.phase}, ${driver.enemyCount()} enemies, ${countOf(world, EnemyShot)} enemy shots, ${world.enabledEntityCount} entities; `
        + describeStepTimes(times, BOSS_WAVE_STEP_BUDGET_MS));
    expect(medianMs < BOSS_WAVE_STEP_BUDGET_MS, `a boss wave ${wave} step stays under ${BOSS_WAVE_STEP_BUDGET_MS} ms (median ${medianMs.toFixed(MS_DECIMALS)} ms)`);
    driver.hold(NO_KEYS);
}

export function prepareSwarmWithoutBosses(world: DebugWorld, driver: SwarmDriver, config: SwarmConfig): void {
    destroyEnemies(world, INCLUDING_BOSSES);
    pinSwarmPerfLoad(config);
    driver.state.augmentPicks = [];
    driver.state.intermissionRemainingMs = config.waves.intermissionMs;
}

export function median(values: readonly number[]): number {
    const sorted = [...values].sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length * HALF)];
}
