import type {AnimationFrameHost} from "../animationFrameScheduler";

export class FakeAnimationFrames implements AnimationFrameHost {
    private readonly pending = new Map<number, (timestampMs: number) => void>();
    private lastHandle = 0;

    public get waiting(): number {
        return this.pending.size;
    }

    public requestAnimationFrame(callback: (timestampMs: number) => void): number {
        this.pending.set(++this.lastHandle, callback);
        return this.lastHandle;
    }

    public cancelAnimationFrame(handle: number): void {
        this.pending.delete(handle);
    }

    public refresh(timestampMs: number): void {
        const due = [...this.pending.values()];
        this.pending.clear();
        for (const callback of due) callback(timestampMs);
    }
}
