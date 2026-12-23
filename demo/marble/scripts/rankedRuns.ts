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

export const FIRST_PLACE = 0;
export const UNKNOWN_RUN = 0;

export function byTime(first: RankedRun, second: RankedRun): number {
    return first.timeMs - second.timeMs;
}
