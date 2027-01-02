import {LimitedRequests} from "../../engine/online/limitedRequests";
import type {Allowance} from "../../engine/online/limitedRequests";

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;

export const READ_ALLOWANCE: Allowance = {perClient: 120, total: 3000, windowMs: MINUTE_MS};
export const POST_ALLOWANCE: Allowance = {perClient: 60, total: 600, windowMs: MINUTE_MS};
export const NEW_NAME_ALLOWANCE: Allowance = {perClient: 8, total: 100, windowMs: HOUR_MS};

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
