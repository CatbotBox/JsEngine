import type {RandomSource} from "../../engine/math/randomSource";
import {simulatedDeliveryMs} from "../../engine/network/networkConditions";
import type {NetworkConditions} from "../../engine/network/networkConditions";

interface ScheduledDelivery {
    readonly atMs: number;
    readonly deliver: () => void;
}

export interface SimulatedLink {
    readonly conditions: NetworkConditions;
    readonly random: RandomSource;
    now(): number;
}

const NO_DELIVERY_YET_MS = 0;
const MIN_TIMER_DELAY_MS = 1;

export class DelayedDelivery {
    private readonly pending: ScheduledDelivery[] = [];
    private lastDeliveryMs = NO_DELIVERY_YET_MS;
    private timer: ReturnType<typeof setTimeout> | undefined;

    public constructor(private readonly link: SimulatedLink) {
    }

    public push(deliver: () => void): void {
        const nowMs = this.link.now();
        const atMs = simulatedDeliveryMs(this.link.conditions, this.link.random, nowMs, this.lastDeliveryMs);
        this.lastDeliveryMs = atMs;
        if (this.pending.length === 0 && atMs <= nowMs) {
            deliver();
            return;
        }
        this.pending.push({atMs, deliver});
        this.arm(nowMs);
    }

    public clear(): void {
        if (this.timer !== undefined) clearTimeout(this.timer);
        this.timer = undefined;
        this.pending.length = 0;
    }

    private arm(nowMs: number): void {
        if (this.timer !== undefined || this.pending.length === 0) return;
        const waitMs = Math.max(MIN_TIMER_DELAY_MS, Math.ceil(this.pending[0].atMs - nowMs));
        this.timer = setTimeout(() => this.flush(), waitMs);
    }

    private flush(): void {
        this.timer = undefined;
        const nowMs = this.link.now();
        while (this.pending.length > 0 && this.pending[0].atMs <= nowMs) this.pending.shift()!.deliver();
        this.arm(this.link.now());
    }
}
