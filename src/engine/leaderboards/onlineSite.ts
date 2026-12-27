import {SiteRequests} from "../online/siteRequests";
import type {SiteAnswer} from "../online/siteRequests";
import type {PlatformSite} from "../platform/platform";
import type {LeaderboardKey} from "./leaderboardSettings";
import {leaderboardPath, onlineOfferPath, PLAYER_NAME_PARAMETER} from "./onlineProtocol";
import type {ScoreSubmission} from "./onlineProtocol";

export const SITE_REQUEST_TIMEOUT_MS = 5000;

const NO_NAME = "";
const NO_QUERY = "";
const OUTLIVES_PAGE = true;

export class OnlineSite {
    private constructor(private readonly requests: SiteRequests) {
    }

    public static of(site: PlatformSite | undefined, timeoutMs: number): OnlineSite | undefined {
        const requests = SiteRequests.of(site, timeoutMs);
        return requests === undefined ? undefined : new OnlineSite(requests);
    }

    public askOffer(): Promise<SiteAnswer | undefined> {
        return this.requests.ask(onlineOfferPath(this.requests.game));
    }

    public askPage(key: LeaderboardKey, playerName: string): Promise<SiteAnswer | undefined> {
        const query = playerName === NO_NAME ? NO_QUERY : `?${new URLSearchParams({[PLAYER_NAME_PARAMETER]: playerName})}`;
        return this.requests.ask(leaderboardPath(this.requests.game, key) + query);
    }

    public sendScore(key: LeaderboardKey, {name, score, details}: ScoreSubmission): Promise<SiteAnswer | undefined> {
        return this.requests.post(leaderboardPath(this.requests.game, key), {name, score, details}, {keepalive: OUTLIVES_PAGE});
    }
}
