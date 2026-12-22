const NEAREST_FRAME_TOLERANCE_DIVISOR = 2;
const NO_FRAME_YET_MS = Number.NEGATIVE_INFINITY;

export class FrameCap {
    private nextFrameAtMs = NO_FRAME_YET_MS;

    public constructor(private readonly capIntervalMs: number) {
    }

    public allows(timestampMs: number, sourceIntervalMs: number): boolean {
        const cap = this.capIntervalMs;
        const toleranceMs = Math.min(sourceIntervalMs, cap) / NEAREST_FRAME_TOLERANCE_DIVISOR;
        if (timestampMs + toleranceMs < this.nextFrameAtMs) return false;
        const fellBehindAFrame = timestampMs - this.nextFrameAtMs >= cap;
        this.nextFrameAtMs = (fellBehindAFrame ? timestampMs : this.nextFrameAtMs) + cap;
        return true;
    }
}
