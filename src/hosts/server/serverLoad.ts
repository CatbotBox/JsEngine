import type {FrameScheduler} from "../../engine/platform";
import {MS_PER_SECOND} from "../../engine/math";

export interface ServerLoadReport {
    readonly ticksPerSecond: number;
    readonly tickMs: number;
    readonly longestFrameMs: number;
    readonly busyShare: number;
    readonly isOverloaded: boolean;
}

export const OVERLOADED_PERIODS = 3;

const FEWEST_TICKS_SHARE = 0.9;
const MOST_BUSY_SHARE = 0.9;
const REPEATED_WARNING_MS = 60_000;
const NOTHING_MS = 0;
const NO_TICKS = 0;
const NO_PERIODS = 0;
const NEVER = -Infinity;

export interface ServerLoadOptions {
    readonly now: () => number;
    readonly tickCount: () => number;
    readonly wantedTicksPerSecond: () => number;
}

export class ServerLoad {
    private busyMs = NOTHING_MS;
    private longestFrameMs = NOTHING_MS;
    private periodStartedMs: number;
    private periodFirstTick = NO_TICKS;
    private overloadedPeriods = NO_PERIODS;
    private warnedAtMs = NEVER;

    public constructor(private readonly options: ServerLoadOptions) {
        this.periodStartedMs = options.now();
    }

    public measured(scheduler: FrameScheduler): FrameScheduler {
        return {
            cappedPacing: scheduler.cappedPacing,
            start: (pacing, onFrame, backlog) => scheduler.start(pacing, frameTimeMs => {
                const startedMs = this.options.now();
                onFrame(frameTimeMs);
                const tookMs = this.options.now() - startedMs;
                this.busyMs += tookMs;
                this.longestFrameMs = Math.max(this.longestFrameMs, tookMs);
            }, backlog),
        };
    }

    public takePeriod(): ServerLoadReport {
        const nowMs = this.options.now(), lastedMs = Math.max(nowMs - this.periodStartedMs, 1), lastTick = this.options.tickCount(), ticks = lastTick - this.periodFirstTick;
        const ticksPerSecond = ticks * MS_PER_SECOND / lastedMs, busyShare = this.busyMs / lastedMs;
        const isSlow = ticksPerSecond < this.options.wantedTicksPerSecond() * FEWEST_TICKS_SHARE || busyShare > MOST_BUSY_SHARE;
        this.overloadedPeriods = isSlow ? this.overloadedPeriods + 1 : NO_PERIODS;
        const report = {ticksPerSecond, tickMs: ticks === NO_TICKS ? NOTHING_MS : this.busyMs / ticks, longestFrameMs: this.longestFrameMs, busyShare, isOverloaded: this.overloadedPeriods >= OVERLOADED_PERIODS};
        this.busyMs = this.longestFrameMs = NOTHING_MS;
        this.periodStartedMs = nowMs;
        this.periodFirstTick = lastTick;
        return report;
    }

    public isWarningDue({isOverloaded}: ServerLoadReport): boolean {
        const nowMs = this.options.now();
        if (!isOverloaded || nowMs - this.warnedAtMs < REPEATED_WARNING_MS) return false;
        this.warnedAtMs = nowMs;
        return true;
    }
}
