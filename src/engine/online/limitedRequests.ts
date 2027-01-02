const MS_PER_SECOND = 1000;
const NO_REQUESTS = 0;
const ONE_SOURCE = 1;

export const MOST_REMEMBERED_CLIENTS = 2000;

export interface Allowance {
    readonly perClient: number;
    readonly total: number;
    readonly windowMs: number;
}

interface RequestCount {
    readonly startedMs: number;
    readonly requests: number;
}

export class LimitedRequests {
    private readonly countByClient = new Map<string, RequestCount>();
    private totalOrNone: RequestCount | undefined;

    public constructor(private readonly allowance: Allowance, private readonly now: () => number) {
    }

    public secondsToWaitOrCount(clientOrNone: string | undefined): number | undefined {
        const wait = this.secondsToWait(clientOrNone);
        if (wait !== undefined) return wait;
        this.count(clientOrNone);
        return undefined;
    }

    public secondsToWait(clientOrNone: string | undefined): number | undefined {
        const nowMs = this.now();
        this.forgetEnded(nowMs);
        const count = clientOrNone === undefined ? undefined : this.countByClient.get(clientOrNone);
        const waitMs = Math.max(this.waitMs(this.totalOrNone, this.allowance.total, nowMs), this.waitMs(count, this.allowance.perClient, nowMs));
        return waitMs > 0 ? Math.ceil(waitMs / MS_PER_SECOND) : undefined;
    }

    public count(clientOrNone: string | undefined): void {
        const nowMs = this.now();
        this.totalOrNone = this.withOneMore(this.totalOrNone, nowMs);
        if (clientOrNone !== undefined) this.remember(clientOrNone, this.withOneMore(this.countByClient.get(clientOrNone), nowMs));
    }

    public secondsToWaitOrCountFairly(clientOrNone: string | undefined): number | undefined {
        const nowMs = this.now();
        this.forgetEnded(nowMs);
        const count = clientOrNone === undefined ? undefined : this.countByClient.get(clientOrNone);
        const perClientWaitMs = this.waitMs(count, this.allowance.perClient, nowMs);
        if (perClientWaitMs > 0) return Math.ceil(perClientWaitMs / MS_PER_SECOND);
        const totalWaitMs = this.waitMs(this.totalOrNone, this.allowance.total, nowMs);
        if (totalWaitMs > 0 && (count?.requests ?? NO_REQUESTS) >= this.fairShareOfTotal()) return Math.ceil(totalWaitMs / MS_PER_SECOND);
        this.totalOrNone = this.withOneMore(this.totalOrNone, nowMs);
        if (clientOrNone !== undefined) this.remember(clientOrNone, this.withOneMore(count, nowMs));
        return undefined;
    }

    private fairShareOfTotal(): number {
        return Math.ceil(this.allowance.total / Math.max(ONE_SOURCE, this.countByClient.size));
    }

    private waitMs(count: RequestCount | undefined, allowed: number, nowMs: number): number {
        return count === undefined || count.requests < allowed ? 0 : count.startedMs + this.allowance.windowMs - nowMs;
    }

    private withOneMore(count: RequestCount | undefined, nowMs: number): RequestCount {
        return {startedMs: count?.startedMs ?? nowMs, requests: (count?.requests ?? 0) + 1};
    }

    private remember(client: string, count: RequestCount): void {
        this.countByClient.set(client, count);
        if (this.countByClient.size > MOST_REMEMBERED_CLIENTS) this.forgetOldestClient();
    }

    private forgetOldestClient(): void {
        for (const client of this.countByClient.keys()) {
            this.countByClient.delete(client);
            return;
        }
    }

    private hasEnded(count: RequestCount, nowMs: number): boolean {
        return nowMs - count.startedMs >= this.allowance.windowMs;
    }

    private forgetEnded(nowMs: number): void {
        if (this.totalOrNone !== undefined && this.hasEnded(this.totalOrNone, nowMs)) this.totalOrNone = undefined;
        for (const [client, count] of this.countByClient) {
            if (!this.hasEnded(count, nowMs)) return;
            this.countByClient.delete(client);
        }
    }
}
