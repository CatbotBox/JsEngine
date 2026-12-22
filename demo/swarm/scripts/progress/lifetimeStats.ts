import {isCount, isRecord} from "./savedValues";
import type {RunRecord} from "./runTracker";

export interface LifetimeStats {
    runs: number;
    kills: number;
    bestWave: number;
    bestCombo: number;
    playTimeMs: number;
    readonly bossesDefeated: Map<string, number>;
    readonly bestWaveByShip: Map<string, number>;
}

const NO_COUNT = 0;
const ONE_RUN = 1;

export function noLifetimeStats(): LifetimeStats {
    return {runs: NO_COUNT, kills: NO_COUNT, bestWave: NO_COUNT, bestCombo: NO_COUNT, playTimeMs: NO_COUNT, bossesDefeated: new Map(), bestWaveByShip: new Map()};
}

export function addRun(stats: LifetimeStats, run: RunRecord): void {
    stats.runs += ONE_RUN;
    stats.kills += run.kills;
    stats.bestWave = Math.max(stats.bestWave, run.wave);
    stats.bestCombo = Math.max(stats.bestCombo, run.bestCombo);
    stats.playTimeMs += Math.round(run.playTimeMs);
    for (const [boss, defeats] of run.bossesDefeated) stats.bossesDefeated.set(boss, (stats.bossesDefeated.get(boss) ?? NO_COUNT) + defeats);
    if (run.earnsMedals) stats.bestWaveByShip.set(run.ship, Math.max(stats.bestWaveByShip.get(run.ship) ?? NO_COUNT, run.wave));
}

export function lowestShipWave(stats: LifetimeStats, ships: readonly {readonly name: string}[], run: RunRecord | undefined): number {
    const medalRun = run?.earnsMedals === true ? run : undefined;
    let lowest = Number.POSITIVE_INFINITY;
    for (const {name} of ships) {
        const recorded = stats.bestWaveByShip.get(name) ?? NO_COUNT;
        lowest = Math.min(lowest, medalRun?.ship === name ? Math.max(recorded, medalRun.wave) : recorded);
    }
    return ships.length === NO_COUNT ? NO_COUNT : lowest;
}

export function lifetimeStatsData(stats: LifetimeStats): unknown {
    return {...stats, bossesDefeated: Object.fromEntries(stats.bossesDefeated), bestWaveByShip: Object.fromEntries(stats.bestWaveByShip)};
}

function countsOf(value: unknown): Map<string, number> | undefined {
    if (!isRecord(value)) return undefined;
    const counts = new Map<string, number>();
    for (const [name, count] of Object.entries(value)) {
        if (!isCount(count)) return undefined;
        counts.set(name, count);
    }
    return counts;
}

export function lifetimeStatsOf(data: unknown): LifetimeStats | undefined {
    if (!isRecord(data)) return undefined;
    const {runs, kills, bestWave, bestCombo, playTimeMs} = data, bossesDefeated = countsOf(data.bossesDefeated), bestWaveByShip = countsOf(data.bestWaveByShip);
    if (!isCount(runs) || !isCount(kills) || !isCount(bestWave) || !isCount(bestCombo) || !isCount(playTimeMs)) return undefined;
    return bossesDefeated === undefined || bestWaveByShip === undefined ? undefined : {runs, kills, bestWave, bestCombo, playTimeMs, bossesDefeated, bestWaveByShip};
}
