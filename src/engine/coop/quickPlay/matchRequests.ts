import {SiteRequests} from "../../online/siteRequests";
import type {SiteAnswer} from "../../online/siteRequests";
import type {PlatformSite} from "../../platform/platform";
import {matchesOfferFrom, matchesPath, matchPath, matchPlayPath, MatchRefusal, matchRefusalFrom, matchSeatFrom} from "./matchProtocol";
import type {InviteRequest, MatchRequest} from "./matchProtocol";

export const MATCH_REQUEST_TIMEOUT_MS = 15_000;

export interface FoundMatch {
    readonly code: string;
    readonly mode: string;
    readonly playUrl: string;
}

export type MatchAnswer = FoundMatch | MatchRefusal;

export class MatchRequests {
    private constructor(private readonly site: SiteRequests) {
    }

    public static of(site: PlatformSite | undefined, timeoutMs: number = MATCH_REQUEST_TIMEOUT_MS): MatchRequests | undefined {
        const requests = SiteRequests.of(site, timeoutMs);
        return requests === undefined ? undefined : new MatchRequests(requests);
    }

    public async askVersion(): Promise<string | undefined> {
        const answer = await this.site.ask(matchesPath(this.site.game));
        return answer?.ok === true ? matchesOfferFrom(answer.data)?.version : undefined;
    }

    public async find(request: MatchRequest): Promise<MatchAnswer> {
        return this.matchIn(await this.site.post(matchesPath(this.site.game), request));
    }

    public async join(code: string, request: InviteRequest): Promise<MatchAnswer> {
        return this.matchIn(await this.site.post(matchPath(this.site.game, code), request));
    }

    private matchIn(answer: SiteAnswer | undefined): MatchAnswer {
        if (answer?.ok !== true) return matchRefusalFrom(answer?.data) ?? MatchRefusal.Failed;
        const found = matchSeatFrom(answer.data);
        if (found === undefined) return MatchRefusal.Failed;
        const {code, seat, mode} = found;
        return {code, mode, playUrl: this.site.socketUrl(matchPlayPath(this.site.game, code, seat))};
    }
}
