const MS_PER_SECOND = 1000;
const MINUTE_MS = 60 * MS_PER_SECOND;
const HOUR_MS = 60 * MINUTE_MS;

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

export const READ_ALLOWANCE: Allowance = {perClient: 120, total: 3000, windowMs: MINUTE_MS};
export const POST_ALLOWANCE: Allowance = {perClient: 60, total: 600, windowMs: MINUTE_MS};
export const NEW_NAME_ALLOWANCE: Allowance = {perClient: 8, total: 100, windowMs: HOUR_MS};

export class LimitedRequests {
    private readonly countByClient = new Map<string, RequestCount>();
    private totalOrNone: RequestCount | undefined;

    public constructor(private readonly allowance: Allowance, private readonly now: () => number) {
    }

    public secondsToWaitOrCount(clientOrNone: string | undefined): number | undefined {
        const nowMs = this.now();
        this.forgetEnded(nowMs);
        const count = clientOrNone === undefined ? undefined : this.countByClient.get(clientOrNone);
        const waitMs = Math.max(this.waitMs(this.totalOrNone, this.allowance.total, nowMs), this.waitMs(count, this.allowance.perClient, nowMs));
        if (waitMs > 0) return Math.ceil(waitMs / MS_PER_SECOND);
        this.totalOrNone = this.withOneMore(this.totalOrNone, nowMs);
        if (clientOrNone !== undefined) this.remember(clientOrNone, this.withOneMore(count, nowMs));
        return undefined;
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

export class RequestLimits {
    private readonly reads: LimitedRequests;
    private readonly posts: LimitedRequests;
    private readonly newNames: LimitedRequests;

    public constructor(now: () => number) {
        this.reads = new LimitedRequests(READ_ALLOWANCE, now);
        this.posts = new LimitedRequests(POST_ALLOWANCE, now);
        this.newNames = new LimitedRequests(NEW_NAME_ALLOWANCE, now);
    }

    public secondsToWaitOrCountRead(clientOrNone: string | undefined): number | undefined {
        return this.reads.secondsToWaitOrCount(clientOrNone);
    }

    public secondsToWaitOrCountPost(clientOrNone: string | undefined): number | undefined {
        return this.posts.secondsToWaitOrCount(clientOrNone);
    }

    public secondsToWaitOrCountNewName(clientOrNone: string | undefined): number | undefined {
        return this.newNames.secondsToWaitOrCount(clientOrNone);
    }
}
