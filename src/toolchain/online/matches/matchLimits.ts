import {LimitedRequests} from "../../../engine/online/limitedRequests";
import type {Allowance} from "../../../engine/online/limitedRequests";

const MINUTE_MS = 60_000;

export const MAX_MATCHES = 8;
export const MAX_MATCH_PLAYERS = 4;
export const MAX_PLACES_PER_CLIENT = 8;
export const START_ALLOWANCE: Allowance = {perClient: 4, total: 40, windowMs: 10 * MINUTE_MS};
export const LOOKUP_ALLOWANCE: Allowance = {perClient: 30, total: 600, windowMs: MINUTE_MS};
export const CRASHES_BEFORE_PAUSE = 3;
export const CRASH_WINDOW_MS = 5 * MINUTE_MS;
export const CRASH_PAUSE_MS = 5 * MINUTE_MS;

const NO_CRASHES: readonly number[] = [];

export class CrashPauses {
    private readonly crashTimesByGame = new Map<string, readonly number[]>();
    private readonly pauseEndByGame = new Map<string, number>();

    public constructor(private readonly now: () => number) {
    }

    public isPaused(game: string): boolean {
        return this.now() < (this.pauseEndByGame.get(game) ?? 0);
    }

    public countCrash(game: string): void {
        const nowMs = this.now(), recent = [...this.crashTimesByGame.get(game) ?? NO_CRASHES, nowMs].filter(crashedMs => nowMs - crashedMs < CRASH_WINDOW_MS);
        if (recent.length < CRASHES_BEFORE_PAUSE) {
            this.crashTimesByGame.set(game, recent);
            return;
        }
        this.crashTimesByGame.delete(game);
        this.pauseEndByGame.set(game, nowMs + CRASH_PAUSE_MS);
    }
}

export class MatchLimits {
    private readonly starts: LimitedRequests;
    private readonly lookups: LimitedRequests;

    public constructor(now: () => number) {
        this.starts = new LimitedRequests(START_ALLOWANCE, now);
        this.lookups = new LimitedRequests(LOOKUP_ALLOWANCE, now);
    }

    public secondsToWaitOrCountStart(clientOrNone: string | undefined): number | undefined {
        return this.starts.secondsToWaitOrCount(clientOrNone);
    }

    public secondsToWaitOrCountLookup(clientOrNone: string | undefined): number | undefined {
        return this.lookups.secondsToWaitOrCount(clientOrNone);
    }
}
