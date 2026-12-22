const NEAREST_FRAME_TOLERANCE_DIVISOR = 2;
const NO_FRAME_YET_MS = Number.NEGATIVE_INFINITY;
const NO_WAIT_MS = 0;

export class FrameCap {
    private nextFrameAtMs = NO_FRAME_YET_MS;

    public constructor(private readonly capIntervalMs: number) {
    }

    public allows(timestampMs: number, sourceIntervalMs: number): boolean {
        const toleranceMs = Math.min(sourceIntervalMs, this.capIntervalMs) / NEAREST_FRAME_TOLERANCE_DIVISOR;
        if (timestampMs + toleranceMs < this.nextFrameAtMs) return false;
        this.take(timestampMs);
        return true;
    }

    public msUntilDue(timestampMs: number): number {
        return Math.max(NO_WAIT_MS, this.nextFrameAtMs - timestampMs);
    }

    public take(timestampMs: number): void {
        const cap = this.capIntervalMs;
        const fellBehindAFrame = timestampMs - this.nextFrameAtMs >= cap;
        this.nextFrameAtMs = (fellBehindAFrame ? timestampMs : this.nextFrameAtMs) + cap;
    }
}
