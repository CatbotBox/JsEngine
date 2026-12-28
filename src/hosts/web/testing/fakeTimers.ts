interface WaitingTimer {
    readonly dueMs: number;
    run(): void;
}

const REPLACED_GLOBALS = ["setTimeout", "clearTimeout"] as const;

export class FakeTimers {
    private readonly waiting = new Map<number, WaitingTimer>();
    private nowMs = 0;
    private lastId = 0;

    public readonly setTimeout = (run: () => void, delayMs: number): number => {
        this.waiting.set(++this.lastId, {dueMs: this.nowMs + delayMs, run});
        return this.lastId;
    };

    public readonly clearTimeout = (idOrNone: number | undefined): void => {
        if (idOrNone !== undefined) this.waiting.delete(idOrNone);
    };

    public advance(ms: number): void {
        this.nowMs += ms;
        for (const [id, {dueMs, run}] of [...this.waiting]) {
            if (dueMs > this.nowMs) continue;
            this.waiting.delete(id);
            run();
        }
    }
}

export function withFakeTimers(body: (timers: FakeTimers) => void): void {
    const timers = new FakeTimers();
    const saved = REPLACED_GLOBALS.map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)!] as const);
    for (const name of REPLACED_GLOBALS) Object.defineProperty(globalThis, name, {value: timers[name], configurable: true, writable: true});
    try {
        body(timers);
    } finally {
        for (const [name, descriptor] of saved) Object.defineProperty(globalThis, name, descriptor);
    }
}
