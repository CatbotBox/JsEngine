export const QUIT_HOLD_TIMEOUT_MS = 2000;

export type QuitHold = () => Promise<unknown>;

export class QuitHolds {
    private readonly _holds = new Set<QuitHold>();

    public hold(settled: QuitHold): () => void {
        const entry: QuitHold = () => settled();
        this._holds.add(entry);
        return () => {
            this._holds.delete(entry);
        };
    }

    public settledOrUndefined(timeoutMs: number = QUIT_HOLD_TIMEOUT_MS): Promise<void> | undefined {
        if (this._holds.size === 0) return undefined;
        const holds = [...this._holds].map(settled => new Promise(resolve => resolve(settled())).catch(() => undefined));
        let timer: ReturnType<typeof setTimeout> | undefined;
        const timeout = new Promise<void>(resolve => {
            timer = setTimeout(resolve, timeoutMs);
        });
        return Promise.race([Promise.all(holds).then(() => undefined), timeout]).finally(() => clearTimeout(timer));
    }

    public quitAfterSettling(quit: () => void, timeoutMs: number = QUIT_HOLD_TIMEOUT_MS): void {
        const settling = this.settledOrUndefined(timeoutMs);
        if (settling === undefined) quit();
        else void settling.then(quit);
    }
}
