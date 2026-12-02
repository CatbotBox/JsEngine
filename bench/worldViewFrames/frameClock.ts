import {FRAME_INTERVAL_MS, wallClockMs} from "./phases";
import type {FrameSchedule} from "./phases";

export type TickMeasured = "measured" | "warmup";

export class FrameClock {
    private _missedTicks = 0;
    private nextIndex = 0;

    public constructor(private readonly schedule: FrameSchedule, private readonly onTick: (measured: TickMeasured) => void, private readonly onEnd: () => void) {
    }

    public get missedTicks(): number {
        return this._missedTicks;
    }

    public start(): void {
        this.wait();
    }

    private wait(): void {
        const dueAtMs = this.schedule.startAtMs + this.nextIndex * FRAME_INTERVAL_MS;
        setTimeout(() => this.tick(), Math.max(0, dueAtMs - wallClockMs()));
    }

    private tick(): void {
        const nowMs = wallClockMs();
        const onTimeIndex = Math.floor((nowMs - this.schedule.startAtMs) / FRAME_INTERVAL_MS);
        const index = Math.max(this.nextIndex, onTimeIndex);
        const scheduledAtMs = this.schedule.startAtMs + index * FRAME_INTERVAL_MS;
        if (scheduledAtMs >= this.schedule.endAtMs) {
            this.onEnd();
            return;
        }
        const measured: TickMeasured = scheduledAtMs >= this.schedule.measureFromMs ? "measured" : "warmup";
        if (measured === "measured") this._missedTicks += index - this.nextIndex;
        this.onTick(measured);
        this.nextIndex = index + 1;
        this.wait();
    }
}
