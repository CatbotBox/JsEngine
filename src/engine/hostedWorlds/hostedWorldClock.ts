import type {World} from "../core/world";
import type {FrameScheduler, Platform} from "../platform/platform";
import {timerFrameScheduler} from "../platform/timerFrameScheduler";

export const NORMAL_CLOCK_SPEED = 1;

const STOPPED_SPEED = 0;
const LISTED = {enumerable: true};

export class HostedWorldClock {
    private _paused = false;
    private _speed = NORMAL_CLOCK_SPEED;
    private _changedAtMs: number;
    private _nowAtChangeMs: number;

    public constructor(private readonly parentNow: () => number) {
        this._changedAtMs = parentNow();
        this._nowAtChangeMs = this._changedAtMs;
    }

    public get paused(): boolean {
        return this._paused;
    }

    public get speed(): number {
        return this._speed;
    }

    public readonly now = (): number => {
        const speed = this._paused ? STOPPED_SPEED : this._speed;
        return this._nowAtChangeMs + (this.parentNow() - this._changedAtMs) * speed;
    };

    public pause(): void {
        this.keepNow();
        this._paused = true;
    }

    public resume(): void {
        this.keepNow();
        this._paused = false;
    }

    public runAtSpeed(speed: number): void {
        if (!Number.isFinite(speed) || speed < STOPPED_SPEED) throw new Error(`HostedWorldClock.runAtSpeed: ${speed} is not a speed; pass a finite number from 0 up`);
        this.keepNow();
        this._speed = speed;
    }

    public stepTick(world: Pick<World, "loopTiming">): void {
        this.keepNow();
        this._nowAtChangeMs += world.loopTiming.tickDeltaMs;
    }

    private keepNow(): void {
        this._nowAtChangeMs = this.now();
        this._changedAtMs = this.parentNow();
    }
}

function schedulerOnClock(scheduler: FrameScheduler, clock: HostedWorldClock): FrameScheduler {
    return {
        ...(scheduler.cappedPacing === undefined ? {} : {cappedPacing: scheduler.cappedPacing}),
        start: (pacing, onFrame, backlog) => scheduler.start(pacing, () => onFrame(clock.now()), backlog),
    };
}

export function platformOnClock(platform: Platform, clock: HostedWorldClock): Platform {
    const scheduler = platform.frameScheduler ?? timerFrameScheduler(() => platform.now());
    return Object.create(platform, {
        now: {value: clock.now, ...LISTED},
        frameScheduler: {value: schedulerOnClock(scheduler, clock), ...LISTED},
    }) as Platform;
}
