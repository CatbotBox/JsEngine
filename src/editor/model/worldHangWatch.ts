export const PULSE_INTERVAL_MS = 1_000;
export const LATE_PULSE_MS = 2_000;
export const ASK_AGAIN_MS = 60_000;

export interface PulseClock {
    now(): number;

    every(intervalMs: number, tick: () => void): () => void;
}

export const REAL_PULSE_CLOCK: PulseClock = {
    now: () => performance.now(),
    every: (intervalMs, tick) => {
        const timer = setInterval(tick, intervalMs);
        return () => clearInterval(timer);
    },
};

export interface HangLimits {
    readonly noticeMs: number;
    readonly restartMs: number;
}

export const HANG_LIMITS: HangLimits = {noticeMs: 3_000, restartMs: 10_000};
export const LONG_REQUEST_HANG_LIMITS: HangLimits = {noticeMs: 10_000, restartMs: 60_000};

export interface HangWatchOptions {
    readonly now: () => number;
    readonly isShown: () => boolean;
    readonly isEditing: () => boolean;
    readonly requestsTakeLong: () => boolean;
    readonly ask: (pulse: number) => void;
    readonly restart: (silentMs: number) => void;
}

const FIRST_PULSE = 1;
const NO_SILENCE_MS = 0;

export class WorldHangWatch {
    private nextPulse = FIRST_PULSE;
    private unanswered: number | undefined;
    private tickedAtMs: number;
    private askedAtMs: number;
    private answeredAtMs: number;
    private silence = NO_SILENCE_MS;
    private limits = HANG_LIMITS;
    private noticeAtMs = HANG_LIMITS.noticeMs;
    private waiting = false;

    public constructor(private readonly options: HangWatchOptions) {
        this.tickedAtMs = this.askedAtMs = this.answeredAtMs = options.now();
    }

    public get lastAnsweredMs(): number {
        return this.answeredAtMs;
    }

    public get silentMs(): number {
        return this.silence;
    }

    public get hangs(): boolean {
        return this.silence >= this.limits.noticeMs;
    }

    public get noticeIsDue(): boolean {
        return this.silence >= this.noticeAtMs;
    }

    public get answerIsOverdue(): boolean {
        return this.unanswered !== undefined && this.options.now() - this.askedAtMs >= HANG_LIMITS.noticeMs;
    }

    public get restartsItself(): boolean {
        return !this.waiting && this.options.isEditing();
    }

    public tick(): void {
        const {now, isShown, requestsTakeLong, ask, restart} = this.options;
        const nowMs = now(), sinceTickMs = nowMs - this.tickedAtMs;
        this.tickedAtMs = nowMs;
        if (this.unanswered === undefined) {
            this.unanswered = this.nextPulse++;
            this.askedAtMs = nowMs;
            ask(this.unanswered);
            return;
        }
        if (!isShown() || sinceTickMs >= LATE_PULSE_MS) {
            this.countFromNow();
            return;
        }
        if (this.silence === NO_SILENCE_MS) {
            this.limits = requestsTakeLong() ? LONG_REQUEST_HANG_LIMITS : HANG_LIMITS;
            this.countFromNow();
        }
        this.silence += sinceTickMs;
        if (this.restartsItself && this.silence >= this.limits.restartMs) restart(this.silence);
    }

    public answered(pulse: number): void {
        if (pulse !== this.unanswered) return;
        this.unanswered = undefined;
        this.answeredAtMs = this.options.now();
        this.waiting = false;
        this.countFromNow();
    }

    public keepWaiting(): void {
        this.waiting = true;
        this.noticeAtMs = this.silence + ASK_AGAIN_MS;
    }

    public stopWaiting(): void {
        this.waiting = false;
        this.noticeAtMs = this.limits.noticeMs;
    }

    private countFromNow(): void {
        this.silence = NO_SILENCE_MS;
        this.noticeAtMs = this.waiting ? ASK_AGAIN_MS : this.limits.noticeMs;
    }
}
