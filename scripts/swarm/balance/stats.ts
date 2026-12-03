import {BossOutcome, RunOutcome} from "./runTypes";
import type {RunResult} from "./runTypes";

export const PERCENT = 100;
export const P10 = 0.1;
export const P50 = 0.5;
export const P90 = 0.9;
export const WIN_WAVES_AFTER_PICK = 3;

const NOT_A_NUMBER = Number.NaN;

export function percentile(values: readonly number[], fraction: number): number {
    if (values.length === 0) return NOT_A_NUMBER;
    const sorted = [...values].sort((a, b) => a - b);
    return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(fraction * sorted.length) - 1))];
}

export function mean(values: readonly number[]): number {
    return values.length === 0 ? NOT_A_NUMBER : values.reduce((sum, value) => sum + value, 0) / values.length;
}

export function share(count: number, total: number): number {
    return total === 0 ? NOT_A_NUMBER : count / total * PERCENT;
}

export function countsOf(keys: readonly string[]): [string, number][] {
    const counts = new Map<string, number>();
    for (const key of keys) counts.set(key, (counts.get(key) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

export function playedRuns(results: readonly RunResult[]): RunResult[] {
    return results.filter(result => result.outcome !== RunOutcome.Failed);
}

export interface BossSummary {
    readonly boss: string;
    readonly wave: number;
    readonly reached: number;
    readonly killed: number;
    readonly killSeconds: readonly number[];
    readonly livesLost: readonly number[];
}

export function bossSummaries(results: readonly RunResult[]): BossSummary[] {
    const byKey = new Map<string, {boss: string, wave: number, reached: number, killed: number, killSeconds: number[], livesLost: number[]}>();
    for (const result of results) {
        for (const fight of result.bosses) {
            const key = `${fight.wave} ${fight.boss}`;
            const summary = byKey.get(key) ?? {boss: fight.boss, wave: fight.wave, reached: 0, killed: 0, killSeconds: [], livesLost: []};
            summary.reached++;
            summary.livesLost.push(fight.livesLost);
            if (fight.outcome === BossOutcome.Killed) {
                summary.killed++;
                summary.killSeconds.push(fight.seconds);
            }
            byKey.set(key, summary);
        }
    }
    return [...byKey.values()].sort((a, b) => a.wave - b.wave);
}

export interface AugmentEffect {
    readonly augment: string;
    readonly offered: number;
    readonly taken: number;
    readonly deltaWaves: number;
    readonly deltaWinPercent: number;
}

interface Stratum {
    readonly takenWaves: number[];
    readonly skippedWaves: number[];
    readonly takenWins: number[];
    readonly skippedWins: number[];
}

function stratumDelta(stratum: Stratum, pick: (stratum: Stratum) => [number[], number[]]): [number, number] {
    const [taken, skipped] = pick(stratum);
    if (taken.length === 0 || skipped.length === 0) return [0, 0];
    const weight = taken.length * skipped.length / (taken.length + skipped.length);
    return [(mean(taken) - mean(skipped)) * weight, weight];
}

export function augmentEffects(results: readonly RunResult[], names: readonly string[]): AugmentEffect[] {
    return names.map(augment => {
        const strata = new Map<number, Stratum>();
        let offered = 0, taken = 0;
        for (const result of results) {
            for (const offer of result.offers) {
                if (!offer.offered.includes(augment)) continue;
                offered++;
                const stratum = strata.get(offer.wave) ?? {takenWaves: [], skippedWaves: [], takenWins: [], skippedWins: []};
                const after = result.waveReached - offer.wave, win = after >= WIN_WAVES_AFTER_PICK ? PERCENT : 0;
                const wasTaken = offer.picked === augment;
                if (wasTaken) taken++;
                (wasTaken ? stratum.takenWaves : stratum.skippedWaves).push(after);
                (wasTaken ? stratum.takenWins : stratum.skippedWins).push(win);
                strata.set(offer.wave, stratum);
            }
        }
        let wavesSum = 0, winsSum = 0, weights = 0;
        for (const stratum of strata.values()) {
            const [waves, weight] = stratumDelta(stratum, s => [s.takenWaves, s.skippedWaves]);
            const [wins] = stratumDelta(stratum, s => [s.takenWins, s.skippedWins]);
            wavesSum += waves;
            winsSum += wins;
            weights += weight;
        }
        return {augment, offered, taken, deltaWaves: weights > 0 ? wavesSum / weights : NOT_A_NUMBER, deltaWinPercent: weights > 0 ? winsSum / weights : NOT_A_NUMBER};
    });
}

export function hitsPerWave(results: readonly RunResult[]): [number, number, number][] {
    const reached = new Map<number, number>(), hits = new Map<number, number>();
    for (const result of results) {
        for (let wave = 1; wave <= result.waveReached; wave++) reached.set(wave, (reached.get(wave) ?? 0) + 1);
        for (const hit of result.hits) hits.set(hit.wave, (hits.get(hit.wave) ?? 0) + 1);
    }
    return [...reached.entries()].sort((a, b) => a[0] - b[0]).map(([wave, runs]) => [wave, runs, (hits.get(wave) ?? 0) / runs]);
}
