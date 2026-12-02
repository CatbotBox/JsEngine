type IntervalHandle = ReturnType<typeof setInterval>;

export class IntervalPoll {
    private timer: IntervalHandle | undefined;

    public constructor(private readonly intervalMs: number, private readonly poll: () => void) {
    }

    public start(): void {
        if (this.timer !== undefined) return;
        this.timer = setInterval(this.poll, this.intervalMs);
        this.poll();
    }

    public stop(): void {
        if (this.timer === undefined) return;
        clearInterval(this.timer);
        this.timer = undefined;
    }
}
