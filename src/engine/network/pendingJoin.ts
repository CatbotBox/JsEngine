import type {NetworkLink} from "./networkLink";
import type {PlayerChallenge} from "./serverIdentity";

export interface ChallengedPlayer {
    readonly tag: Uint8Array;
    readonly challenge: PlayerChallenge;
}

export class PendingJoin {
    public challengedOrNone: ChallengedPlayer | undefined;

    public constructor(public readonly link: NetworkLink, public readonly addressOrNone: string | undefined, private readonly startedMs: number) {
    }

    public waitedMs(nowMs: number): number {
        return nowMs - this.startedMs;
    }
}
