export interface RankedRun {
    readonly timeMs: number;
    readonly falls: number;
    readonly gems: number;
    readonly run: number;
    readonly date?: string;
}

export interface MarathonRun extends RankedRun {
    readonly splitsMs: readonly number[];
}

export const NOT_RANKED = -1;
export const FIRST_PLACE = 0;
export const UNKNOWN_RUN = 0;

const NOT_FOUND = -1;

export function insertRankedRun<Run extends RankedRun>(runs: Run[], run: Run, keptRuns: number): number {
    const below = runs.findIndex(existing => run.timeMs < existing.timeMs);
    const rank = below === NOT_FOUND ? runs.length : below;
    if (rank >= keptRuns) return NOT_RANKED;
    runs.splice(rank, 0, run);
    runs.length = Math.min(runs.length, keptRuns);
    return rank;
}

export function byTime(first: RankedRun, second: RankedRun): number {
    return first.timeMs - second.timeMs;
}
