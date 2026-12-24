const SCROLL_MS = 120;

export class SmoothScroll {
    private _from = 0;
    private _to = 0;
    private _elapsedMs = SCROLL_MS;

    public get isMoving(): boolean {
        return this._elapsedMs < SCROLL_MS;
    }

    public get target(): number {
        return this._to;
    }

    public start(from: number, to: number): void {
        this._from = from;
        this._to = to;
        this._elapsedMs = 0;
    }

    public stop(): void {
        this._elapsedMs = SCROLL_MS;
    }

    public advance(milliseconds: number): number {
        this._elapsedMs = Math.min(SCROLL_MS, this._elapsedMs + milliseconds);
        const left = 1 - this._elapsedMs / SCROLL_MS;
        return this._to + (this._from - this._to) * left * left;
    }
}
