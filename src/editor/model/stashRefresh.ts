export interface StashTaken {
    readonly changes: number;
    readonly costMs: number;
}

export interface StashRefreshTarget {
    changes(): number;

    ready(): boolean;

    take(): Promise<StashTaken | undefined>;
}

export const STASH_CHECK_INTERVAL_MS = 100;
export const STASH_AFTER_QUIET_MS = 300;
export const STASH_AT_LATEST_AFTER_MS = 2_000;
export const CHEAP_STASH_MS = 30;
export const STASH_TIME_SHARE = 0.02;

const ANY_TIME_MS = -Infinity;

export class StashRefresh {
    private timer: ReturnType<typeof setInterval> | undefined;
    private taking: Promise<void> | undefined;
    private stashedChanges: number | undefined;
    private seenChanges: number | undefined;
    private firstChangeMs: number | undefined;
    private lastChangeMs = ANY_TIME_MS;
    private notBeforeMs = ANY_TIME_MS;

    public constructor(private readonly target: StashRefreshTarget, private readonly now: () => number = () => performance.now()) {
    }

    public start(): void {
        this.timer ??= setInterval(() => this.check(), STASH_CHECK_INTERVAL_MS);
    }

    public stop(): void {
        clearInterval(this.timer);
        this.timer = undefined;
    }

    public forget(): void {
        this.stashedChanges = undefined;
        this.soon();
    }

    public soon(): void {
        this.notBeforeMs = ANY_TIME_MS;
    }

    public check(): void {
        const changes = this.target.changes(), nowMs = this.now();
        if (changes === this.stashedChanges) {
            this.firstChangeMs = undefined;
            return;
        }
        this.firstChangeMs ??= nowMs;
        if (changes !== this.seenChanges) {
            this.seenChanges = changes;
            this.lastChangeMs = nowMs;
        }
        const due = nowMs - this.lastChangeMs >= STASH_AFTER_QUIET_MS || nowMs - this.firstChangeMs >= STASH_AT_LATEST_AFTER_MS;
        if (due && nowMs >= this.notBeforeMs && this.taking === undefined && this.target.ready()) void this.take();
    }

    public async flush(): Promise<void> {
        await this.taking;
        if (this.target.changes() !== this.stashedChanges && this.target.ready()) await this.take();
    }

    private take(): Promise<void> {
        this.taking = this.target.take().then(taken => {
            if (taken === undefined) return;
            this.stashedChanges = taken.changes;
            this.firstChangeMs = undefined;
            if (taken.costMs > CHEAP_STASH_MS) this.notBeforeMs = this.now() + taken.costMs / STASH_TIME_SHARE;
        }).finally(() => this.taking = undefined);
        return this.taking;
    }
}
