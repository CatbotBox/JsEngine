import {MatchRefusal} from "../../../engine/coop";
import type {MatchRefusalAnswer} from "../../../engine/coop";
import {OnlineRefusal, OnlineStatus} from "../onlineAnswers";

export class RefusedMatch extends OnlineRefusal {
    public constructor(private readonly reason: MatchRefusal, status: OnlineStatus, sentence: string, headers?: Readonly<Record<string, string>>) {
        super(status, sentence, headers);
    }

    public override get answer(): MatchRefusalAnswer {
        return {error: this.message, reason: this.reason};
    }
}

export function outdatedPage(): RefusedMatch {
    return new RefusedMatch(MatchRefusal.Outdated, OnlineStatus.Conflict, "This page is older than the game on the server; reload it.");
}

export function fullMatch(): RefusedMatch {
    return new RefusedMatch(MatchRefusal.Full, OnlineStatus.Conflict, "This match is full.");
}

export function endedMatch(): RefusedMatch {
    return new RefusedMatch(MatchRefusal.Ended, OnlineStatus.NotFound, "This match has ended.");
}

export function noFreeMatch(): RefusedMatch {
    return new RefusedMatch(MatchRefusal.Busy, OnlineStatus.ServiceUnavailable, "All matches of this server are in use; try again later.");
}

export function tooManyMatchRequests(secondsToWait: number): RefusedMatch {
    return new RefusedMatch(MatchRefusal.TooSoon, OnlineStatus.TooManyRequests, "There were too many requests; try again later.", {"Retry-After": String(secondsToWait)});
}

export function failedMatch(): RefusedMatch {
    return new RefusedMatch(MatchRefusal.Failed, OnlineStatus.ServiceUnavailable, "The match could not start; try again later.");
}

export function foreignPage(): OnlineRefusal {
    return new OnlineRefusal(OnlineStatus.Forbidden, "Only a page of this site can ask for a match: its Origin header must name the host of the Host header. A tunnel that rewrites the Host header has to keep it, or send the public one as X-Forwarded-Host.");
}

export function unusableMatchRequest(): OnlineRefusal {
    return new OnlineRefusal(OnlineStatus.BadRequest, "This is not a request for a match.");
}

export function socketRequired(): OnlineRefusal {
    return new OnlineRefusal(OnlineStatus.UpgradeRequired, "A match is played over a WebSocket.", {Upgrade: "websocket"});
}
