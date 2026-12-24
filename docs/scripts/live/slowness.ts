const SLOW_FRAME_MS = 100;
const MOST_SLOW_MS = 1500;
const LEAST_SLOW_FRAMES = 2;

export class Slowness {
    private _slowMs = 0;
    private _slowFrames = 0;

    public add(frameMs: number): void {
        const isSlow = frameMs > SLOW_FRAME_MS;
        this._slowMs = isSlow ? this._slowMs + frameMs : 0;
        this._slowFrames = isSlow ? this._slowFrames + 1 : 0;
    }

    public get isTooMuch(): boolean {
        return this._slowMs > MOST_SLOW_MS && this._slowFrames >= LEAST_SLOW_FRAMES;
    }
}
