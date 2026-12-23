import {SAVED_COUNT, savedMap, savedRecord} from "@jsengine/engine/saveData";
import type {SavedIn} from "@jsengine/engine/saveData";
import type {RunRecord} from "./runTracker";

export const LIFETIME_STATS = savedRecord({
    runs: SAVED_COUNT, kills: SAVED_COUNT, bestWave: SAVED_COUNT, bestCombo: SAVED_COUNT, playTimeMs: SAVED_COUNT,
    bossesDefeated: savedMap(SAVED_COUNT), bestWaveByShip: savedMap(SAVED_COUNT),
});

export type LifetimeStats = SavedIn<typeof LIFETIME_STATS>;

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
